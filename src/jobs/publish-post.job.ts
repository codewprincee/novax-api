import { Job } from 'bullmq';
import { Post, SocialAccount, Analytics, Platform } from '@/models';
import { TwitterApi } from 'twitter-api-v2';
import { logger } from '@/utils/logger';
import { IPublishResult } from '@/models/Post';

interface PublishJobData {
  postId: string;
  userId: string;
}

export async function publishPostJob(job: Job<PublishJobData>): Promise<IPublishResult[]> {
  const { postId, userId } = job.data;

  // Get the post
  const post = await Post.findById(postId);
  if (!post) {
    throw new Error(`Post ${postId} not found`);
  }

  if (post.status === 'published') {
    logger.info(`Post ${postId} already published, skipping`);
    return [];
  }

  // Update status to publishing
  post.status = 'publishing';
  await post.save();

  const results: IPublishResult[] = [];

  // Get connected accounts for the platforms (include accessToken which has select: false)
  const accounts = await SocialAccount.find({
    userId,
    platform: { $in: post.platforms },
    isActive: true,
  }).select('+accessToken +refreshToken');

  // Publish to each platform
  for (const platform of post.platforms) {
    const account = accounts.find(a => a.platform === platform);

    if (!account) {
      results.push({
        platform,
        success: false,
        error: `No connected ${platform} account`,
      });
      continue;
    }

    try {
      let platformPostId: string | undefined;

      if (platform === 'twitter') {
        platformPostId = await publishToTwitter(post, account);
      } else if (platform === 'linkedin') {
        platformPostId = await publishToLinkedIn(post, account);
      }

      results.push({
        platform,
        success: true,
        platformPostId,
      });

      // Save platform post ID
      if (!post.platformPostIds) {
        post.platformPostIds = {};
      }
      if (platformPostId) {
        post.platformPostIds[platform] = platformPostId;
      }

    } catch (err: any) {
      logger.error(`Failed to publish to ${platform}:`, err);
      results.push({
        platform,
        success: false,
        error: err.message,
      });
    }
  }

  // Update post status based on results
  const allSuccessful = results.every(r => r.success);
  const anySuccessful = results.some(r => r.success);

  if (allSuccessful) {
    post.status = 'published';
    post.publishedAt = new Date();
  } else if (anySuccessful) {
    post.status = 'partial';
    post.publishedAt = new Date();
  } else {
    post.status = 'failed';
  }

  post.publishResults = results;
  await post.save();

  // Create initial analytics record for published posts
  if (anySuccessful) {
    for (const result of results) {
      if (result.success) {
        await Analytics.create({
          userId,
          postId: post._id,
          platform: result.platform,
          date: new Date(),
          impressions: 0,
          engagements: 0,
          likes: 0,
          retweets: 0,
          replies: 0,
          clicks: 0,
        });
      }
    }
  }

  return results;
}

async function publishToTwitter(post: any, account: any): Promise<string> {
  const client = new TwitterApi(account.accessToken);

  // Handle thread posts
  if (post.isThread && post.threadPosts && post.threadPosts.length > 0) {
    const tweets = [
      { text: post.content },
      ...post.threadPosts.map((tp: any) => ({ text: tp.content })),
    ];

    // Post as thread
    let lastTweetId: string | undefined;
    const tweetIds: string[] = [];

    for (const tweet of tweets) {
      const result = await client.v2.tweet({
        text: tweet.text,
        ...(lastTweetId && { reply: { in_reply_to_tweet_id: lastTweetId } }),
      });
      lastTweetId = result.data.id;
      tweetIds.push(result.data.id);
    }

    return tweetIds[0]; // Return first tweet ID
  }

  // Single tweet
  const tweetOptions: any = { text: post.content };

  // Handle media uploads
  if (post.mediaUrls && post.mediaUrls.length > 0) {
    const mediaIds: string[] = [];

    for (const mediaUrl of post.mediaUrls.slice(0, 4)) { // Twitter max 4 images
      try {
        // Download and upload media to Twitter
        const response = await fetch(mediaUrl);
        const buffer = Buffer.from(await response.arrayBuffer());
        const mediaId = await client.v1.uploadMedia(buffer, {
          mimeType: getMimeType(mediaUrl),
        });
        mediaIds.push(mediaId);
      } catch (err) {
        logger.error(`Failed to upload media to Twitter:`, err);
      }
    }

    if (mediaIds.length > 0) {
      tweetOptions.media = { media_ids: mediaIds };
    }
  }

  const result = await client.v2.tweet(tweetOptions);
  return result.data.id;
}

async function publishToLinkedIn(post: any, account: any): Promise<string> {
  const accessToken = account.accessToken;
  const personUrn = `urn:li:person:${account.platformUserId}`;

  // Build the post payload
  const payload: any = {
    author: personUrn,
    lifecycleState: 'PUBLISHED',
    specificContent: {
      'com.linkedin.ugc.ShareContent': {
        shareCommentary: {
          text: post.content,
        },
        shareMediaCategory: 'NONE',
      },
    },
    visibility: {
      'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC',
    },
  };

  // Handle media
  if (post.mediaUrls && post.mediaUrls.length > 0) {
    const mediaUrl = post.mediaUrls[0]; // LinkedIn allows 1 image for basic posts

    // Register upload
    const registerResponse = await fetch('https://api.linkedin.com/v2/assets?action=registerUpload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        registerUploadRequest: {
          recipes: ['urn:li:digitalmediaRecipe:feedshare-image'],
          owner: personUrn,
          serviceRelationships: [
            {
              relationshipType: 'OWNER',
              identifier: 'urn:li:userGeneratedContent',
            },
          ],
        },
      }),
    });

    const registerData = await registerResponse.json();

    if (registerData.value) {
      const uploadUrl = registerData.value.uploadMechanism['com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest'].uploadUrl;
      const asset = registerData.value.asset;

      // Download image and upload to LinkedIn
      const imageResponse = await fetch(mediaUrl);
      const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());

      await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'image/png',
        },
        body: imageBuffer,
      });

      payload.specificContent['com.linkedin.ugc.ShareContent'].shareMediaCategory = 'IMAGE';
      payload.specificContent['com.linkedin.ugc.ShareContent'].media = [
        {
          status: 'READY',
          media: asset,
        },
      ];
    }
  }

  // Create the post
  const response = await fetch('https://api.linkedin.com/v2/ugcPosts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(`LinkedIn API error: ${JSON.stringify(errorData)}`);
  }

  const postId = response.headers.get('x-restli-id') || '';
  return postId;
}

function getMimeType(url: string): string {
  const extension = url.split('.').pop()?.toLowerCase();
  const mimeTypes: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    mp4: 'video/mp4',
  };
  return mimeTypes[extension || ''] || 'image/jpeg';
}
