import { Job } from 'bullmq';
import { Post, SocialAccount, Analytics, User } from '@/models';
import { TwitterApi } from 'twitter-api-v2';
import { logger } from '@/utils/logger';

interface SyncJobData {
  type: 'single-user' | 'all-users';
  userId?: string;
  accountId?: string;
}

export async function syncAnalyticsJob(job: Job<SyncJobData>): Promise<{ synced: number }> {
  const { type, userId, accountId } = job.data;

  let accounts: any[] = [];

  if (type === 'single-user' && userId) {
    accounts = await SocialAccount.find({ userId, isActive: true });
  } else if (type === 'all-users') {
    // Get all active accounts (limit to avoid overwhelming the system)
    accounts = await SocialAccount.find({ isActive: true }).limit(100);
  } else if (accountId) {
    const account = await SocialAccount.findById(accountId);
    if (account) accounts = [account];
  }

  let syncedCount = 0;

  for (const account of accounts) {
    try {
      if (account.platform === 'twitter') {
        await syncTwitterAnalytics(account);
        syncedCount++;
      } else if (account.platform === 'linkedin') {
        await syncLinkedInAnalytics(account);
        syncedCount++;
      }

      await job.updateProgress((syncedCount / accounts.length) * 100);
    } catch (err: any) {
      logger.error(`Failed to sync analytics for account ${account._id}:`, err);
    }
  }

  return { synced: syncedCount };
}

async function syncTwitterAnalytics(account: any): Promise<void> {
  const client = new TwitterApi(account.accessToken);

  try {
    // Get user metrics
    const { data: user } = await client.v2.me({
      'user.fields': ['public_metrics'],
    });

    const metrics = user.public_metrics;

    // Update or create today's analytics record
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    await Analytics.findOneAndUpdate(
      {
        userId: account.userId,
        platform: 'twitter',
        date: today,
        postId: { $exists: false },
      },
      {
        $set: {
          followers: metrics?.followers_count || 0,
          following: metrics?.following_count || 0,
          tweetCount: metrics?.tweet_count || 0,
        },
      },
      { upsert: true }
    );

    // Get recent tweets and their metrics
    const posts = await Post.find({
      userId: account.userId,
      platforms: 'twitter',
      status: 'published',
      'platformPostIds.twitter': { $exists: true },
      publishedAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }, // Last 7 days
    }).limit(50);

    for (const post of posts) {
      const tweetId = post.platformPostIds?.twitter;
      if (!tweetId) continue;

      try {
        const { data: tweet } = await client.v2.singleTweet(tweetId, {
          'tweet.fields': ['public_metrics'],
        });

        const tweetMetrics = tweet.public_metrics;

        if (tweetMetrics) {
          await Analytics.findOneAndUpdate(
            {
              userId: account.userId,
              postId: post._id,
              platform: 'twitter',
            },
            {
              $set: {
                impressions: tweetMetrics.impression_count || 0,
                likes: tweetMetrics.like_count || 0,
                retweets: tweetMetrics.retweet_count || 0,
                replies: tweetMetrics.reply_count || 0,
                quotes: tweetMetrics.quote_count || 0,
                engagements:
                  (tweetMetrics.like_count || 0) +
                  (tweetMetrics.retweet_count || 0) +
                  (tweetMetrics.reply_count || 0) +
                  (tweetMetrics.quote_count || 0),
                date: today,
              },
            },
            { upsert: true }
          );
        }
      } catch (err) {
        // Tweet might have been deleted
        logger.warn(`Could not fetch metrics for tweet ${tweetId}`);
      }
    }

    logger.info(`Synced Twitter analytics for account ${account._id}`);
  } catch (err: any) {
    logger.error(`Twitter analytics sync error:`, err);
    throw err;
  }
}

async function syncLinkedInAnalytics(account: any): Promise<void> {
  const accessToken = account.accessToken;

  try {
    // Get user profile with network size
    const profileResponse = await fetch(
      'https://api.linkedin.com/v2/networkSizes/urn:li:person:' + account.platformUserId + '?edgeType=CompanyFollowedByMember',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    let followers = 0;
    if (profileResponse.ok) {
      const profileData = await profileResponse.json();
      followers = profileData.firstDegreeSize || 0;
    }

    // Update today's analytics
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    await Analytics.findOneAndUpdate(
      {
        userId: account.userId,
        platform: 'linkedin',
        date: today,
        postId: { $exists: false },
      },
      {
        $set: {
          followers,
        },
      },
      { upsert: true }
    );

    // Get recent posts and their metrics
    const posts = await Post.find({
      userId: account.userId,
      platforms: 'linkedin',
      status: 'published',
      'platformPostIds.linkedin': { $exists: true },
      publishedAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
    }).limit(50);

    for (const post of posts) {
      const linkedInPostId = post.platformPostIds?.linkedin;
      if (!linkedInPostId) continue;

      try {
        // LinkedIn's share statistics API
        const statsResponse = await fetch(
          `https://api.linkedin.com/v2/socialActions/${encodeURIComponent(linkedInPostId)}`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          }
        );

        if (statsResponse.ok) {
          const statsData = await statsResponse.json();

          await Analytics.findOneAndUpdate(
            {
              userId: account.userId,
              postId: post._id,
              platform: 'linkedin',
            },
            {
              $set: {
                likes: statsData.likesSummary?.totalLikes || 0,
                comments: statsData.commentsSummary?.totalFirstLevelComments || 0,
                engagements:
                  (statsData.likesSummary?.totalLikes || 0) +
                  (statsData.commentsSummary?.totalFirstLevelComments || 0),
                date: today,
              },
            },
            { upsert: true }
          );
        }
      } catch (err) {
        logger.warn(`Could not fetch metrics for LinkedIn post ${linkedInPostId}`);
      }
    }

    logger.info(`Synced LinkedIn analytics for account ${account._id}`);
  } catch (err: any) {
    logger.error(`LinkedIn analytics sync error:`, err);
    throw err;
  }
}
