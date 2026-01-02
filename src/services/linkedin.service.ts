import { logger } from '@/utils/logger';
import { SocialAccount, ISocialAccount } from '@/models/SocialAccount';

export interface LinkedInPost {
  id: string;
  content: string;
  publishedAt: Date;
  mediaUrls: string[];
  metrics: {
    likes: number;
    comments: number;
    shares: number;
    impressions: number;
  };
}

export interface LinkedInUserInfo {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  profilePicture?: string;
}

// LinkedIn API Base URLs
const LINKEDIN_API_BASE = 'https://api.linkedin.com/v2';
const LINKEDIN_REST_BASE = 'https://api.linkedin.com/rest';

/**
 * Fetch user's LinkedIn posts
 * Note: Requires r_member_social scope (LinkedIn Partner Program)
 */
export async function fetchUserPosts(
  accessToken: string,
  authorUrn: string,
  count: number = 30
): Promise<LinkedInPost[]> {
  try {
    // LinkedIn API endpoint for user's posts
    // This requires the r_member_social scope
    const response = await fetch(
      `${LINKEDIN_REST_BASE}/posts?author=${encodeURIComponent(authorUrn)}&q=author&count=${count}`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'LinkedIn-Version': '202401',
          'X-Restli-Protocol-Version': '2.0.0',
        },
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      logger.error('LinkedIn API error fetching posts:', {
        status: response.status,
        error: errorText,
      });

      // If API not available, return empty array
      if (response.status === 403) {
        logger.warn('LinkedIn post reading not available - may require Partner Program access');
        return [];
      }

      throw new Error(`LinkedIn API error: ${response.status}`);
    }

    const data = await response.json();

    // Transform LinkedIn response to our format
    const posts: LinkedInPost[] = (data.elements || []).map((post: any) => ({
      id: post.id,
      content: post.commentary || post.specificContent?.shareCommentary?.text || '',
      publishedAt: new Date(post.createdAt || post.created?.time),
      mediaUrls: extractMediaUrls(post),
      metrics: {
        likes: 0,
        comments: 0,
        shares: 0,
        impressions: 0,
      },
    }));

    return posts;
  } catch (error) {
    logger.error('Error fetching LinkedIn posts:', error);
    throw error;
  }
}

/**
 * Get engagement metrics for a specific post
 */
export async function getPostMetrics(
  accessToken: string,
  postUrn: string
): Promise<{ likes: number; comments: number; shares: number; impressions: number }> {
  try {
    const response = await fetch(
      `${LINKEDIN_REST_BASE}/socialActions/${encodeURIComponent(postUrn)}`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'LinkedIn-Version': '202401',
          'X-Restli-Protocol-Version': '2.0.0',
        },
      }
    );

    if (!response.ok) {
      logger.warn('Could not fetch post metrics:', response.status);
      return { likes: 0, comments: 0, shares: 0, impressions: 0 };
    }

    const data = await response.json();

    return {
      likes: data.likesSummary?.totalLikes || 0,
      comments: data.commentsSummary?.totalFirstLevelComments || 0,
      shares: data.sharesSummary?.shareCount || 0,
      impressions: 0, // Not available in this endpoint
    };
  } catch (error) {
    logger.error('Error fetching post metrics:', error);
    return { likes: 0, comments: 0, shares: 0, impressions: 0 };
  }
}

/**
 * Publish a post to LinkedIn
 */
export async function publishPost(
  accessToken: string,
  authorUrn: string,
  content: string,
  mediaUrls?: string[]
): Promise<string> {
  try {
    const postBody: any = {
      author: authorUrn,
      lifecycleState: 'PUBLISHED',
      specificContent: {
        'com.linkedin.ugc.ShareContent': {
          shareCommentary: {
            text: content,
          },
          shareMediaCategory: mediaUrls && mediaUrls.length > 0 ? 'IMAGE' : 'NONE',
        },
      },
      visibility: {
        'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC',
      },
    };

    // Add media if provided
    if (mediaUrls && mediaUrls.length > 0) {
      postBody.specificContent['com.linkedin.ugc.ShareContent'].media = mediaUrls.map(url => ({
        status: 'READY',
        originalUrl: url,
      }));
    }

    const response = await fetch(`${LINKEDIN_API_BASE}/ugcPosts`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify(postBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger.error('LinkedIn publish error:', {
        status: response.status,
        error: errorText,
      });
      throw new Error(`LinkedIn publish failed: ${response.status}`);
    }

    const data = await response.json();
    return data.id;
  } catch (error) {
    logger.error('Error publishing to LinkedIn:', error);
    throw error;
  }
}

/**
 * Refresh LinkedIn access token
 */
export async function refreshAccessToken(
  refreshToken: string,
  clientId: string,
  clientSecret: string
): Promise<{ accessToken: string; expiresIn: number }> {
  try {
    const response = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });

    if (!response.ok) {
      throw new Error(`Token refresh failed: ${response.status}`);
    }

    const data = await response.json();
    return {
      accessToken: data.access_token,
      expiresIn: data.expires_in,
    };
  } catch (error) {
    logger.error('Error refreshing LinkedIn token:', error);
    throw error;
  }
}

/**
 * Check if token needs refresh and refresh if necessary
 */
export async function refreshTokenIfNeeded(
  account: ISocialAccount
): Promise<string> {
  // If token expires within 1 hour, refresh it
  if (account.tokenExpiresAt && account.tokenExpiresAt < new Date(Date.now() + 60 * 60 * 1000)) {
    if (!account.refreshToken) {
      throw new Error('No refresh token available');
    }

    const clientId = process.env.LINKEDIN_CLIENT_ID;
    const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
      throw new Error('LinkedIn credentials not configured');
    }

    const { accessToken, expiresIn } = await refreshAccessToken(
      account.refreshToken,
      clientId,
      clientSecret
    );

    // Update account with new token
    await SocialAccount.findByIdAndUpdate(account._id, {
      accessToken,
      tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
    });

    return accessToken;
  }

  return account.accessToken;
}

/**
 * Get LinkedIn user info
 */
export async function getUserInfo(accessToken: string): Promise<LinkedInUserInfo> {
  const response = await fetch(`${LINKEDIN_API_BASE}/userinfo`, {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to get user info: ${response.status}`);
  }

  const data = await response.json();

  return {
    id: data.sub,
    firstName: data.given_name || '',
    lastName: data.family_name || '',
    email: data.email,
    profilePicture: data.picture,
  };
}

// Helper function to extract media URLs from LinkedIn post
function extractMediaUrls(post: any): string[] {
  const media = post.specificContent?.['com.linkedin.ugc.ShareContent']?.media || [];
  return media.map((m: any) => m.originalUrl || m.thumbnails?.[0]?.url).filter(Boolean);
}
