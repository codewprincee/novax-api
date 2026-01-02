import { Job } from 'bullmq';
import { SocialAccount } from '@/models/SocialAccount';
import { SyncedPost } from '@/models/SyncedPost';
import { LinkedInSyncStatus } from '@/models/LinkedInSyncStatus';
import { User } from '@/models/User';
import { logger } from '@/utils/logger';
import * as linkedInService from '@/services/linkedin.service';
import { getTierLimits } from '@/config/tier-limits';
import { analyzeUserVoice } from '@/services/voice-analysis.service';

export interface LinkedInSyncJobData {
  type: 'single-user' | 'all-users';
  userId?: string;
  accountId?: string;
  syncType?: 'full' | 'incremental';
}

export interface SyncResult {
  success: boolean;
  postsSynced: number;
  errors: string[];
  userId?: string;
}

/**
 * Main job handler for LinkedIn post sync
 */
export async function linkedInSyncJob(job: Job<LinkedInSyncJobData>): Promise<SyncResult> {
  const { type, userId, accountId, syncType = 'incremental' } = job.data;

  logger.info(`Processing LinkedIn sync job: ${type}`, { userId, accountId, syncType });

  if (type === 'all-users') {
    return await syncAllUsers();
  }

  if (!userId || !accountId) {
    return {
      success: false,
      postsSynced: 0,
      errors: ['Missing userId or accountId'],
    };
  }

  return await syncUserPosts(userId, accountId, syncType);
}

/**
 * Sync posts for all users with LinkedIn sync enabled
 */
async function syncAllUsers(): Promise<SyncResult> {
  const results: SyncResult = {
    success: true,
    postsSynced: 0,
    errors: [],
  };

  try {
    // Find all LinkedIn accounts with sync enabled
    const syncStatuses = await LinkedInSyncStatus.find({
      syncEnabled: true,
      $or: [
        { nextSyncAt: { $lte: new Date() } },
        { nextSyncAt: null },
      ],
    }).lean();

    logger.info(`Found ${syncStatuses.length} accounts to sync`);

    for (const status of syncStatuses) {
      try {
        const result = await syncUserPosts(
          status.userId.toString(),
          status.accountId.toString(),
          'incremental'
        );

        results.postsSynced += result.postsSynced;
        if (!result.success) {
          results.errors.push(...result.errors);
        }
      } catch (error) {
        results.errors.push(`Failed to sync user ${status.userId}: ${error}`);
      }
    }

    results.success = results.errors.length === 0;
  } catch (error) {
    logger.error('Error syncing all users:', error);
    results.success = false;
    results.errors.push(`Sync all users failed: ${error}`);
  }

  return results;
}

/**
 * Sync posts for a specific user
 */
async function syncUserPosts(
  userId: string,
  accountId: string,
  syncType: 'full' | 'incremental'
): Promise<SyncResult> {
  const result: SyncResult = {
    success: false,
    postsSynced: 0,
    errors: [],
    userId,
  };

  try {
    // Get user and check tier
    const user = await User.findById(userId).lean();
    if (!user) {
      result.errors.push('User not found');
      return result;
    }

    const tierLimits = getTierLimits(user.tier || 'free');
    if (!tierLimits.linkedInSync) {
      result.errors.push('LinkedIn sync not available for this tier');
      return result;
    }

    // Get LinkedIn account with tokens
    const account = await SocialAccount.findById(accountId)
      .select('+accessToken +refreshToken')
      .lean();

    if (!account || account.platform !== 'linkedin') {
      result.errors.push('LinkedIn account not found');
      return result;
    }

    // Update sync status to in_progress
    await LinkedInSyncStatus.findOneAndUpdate(
      { accountId },
      {
        userId,
        accountId,
        lastSyncStatus: 'in_progress',
      },
      { upsert: true }
    );

    // Refresh token if needed
    let accessToken = account.accessToken;
    try {
      accessToken = await linkedInService.refreshTokenIfNeeded(account as any);
    } catch (tokenError) {
      logger.warn('Token refresh failed, using existing token:', tokenError);
    }

    // Fetch posts from LinkedIn
    const authorUrn = `urn:li:person:${account.platformUserId}`;
    const postsLimit = tierLimits.syncedPostsLimit;

    let posts: linkedInService.LinkedInPost[] = [];
    try {
      posts = await linkedInService.fetchUserPosts(accessToken, authorUrn, postsLimit);
    } catch (fetchError) {
      logger.error('Error fetching LinkedIn posts:', fetchError);

      // Update sync status with error
      await LinkedInSyncStatus.findOneAndUpdate(
        { accountId },
        {
          lastSyncStatus: 'failed',
          lastSyncAt: new Date(),
          $push: {
            syncErrors: {
              error: `Fetch failed: ${fetchError}`,
              occurredAt: new Date(),
            },
          },
        }
      );

      result.errors.push(`Failed to fetch posts: ${fetchError}`);
      return result;
    }

    // Save posts to database
    let syncedCount = 0;
    for (const post of posts) {
      try {
        await SyncedPost.findOneAndUpdate(
          {
            platformPostId: post.id,
            platform: 'linkedin',
          },
          {
            userId,
            accountId,
            platform: 'linkedin',
            platformPostId: post.id,
            content: post.content,
            mediaUrls: post.mediaUrls,
            publishedAt: post.publishedAt,
            metrics: post.metrics,
            syncedAt: new Date(),
            isUsedForTraining: true,
          },
          { upsert: true }
        );
        syncedCount++;
      } catch (saveError) {
        logger.error('Error saving synced post:', saveError);
        result.errors.push(`Failed to save post ${post.id}`);
      }
    }

    // Calculate next sync time based on tier
    const nextSyncAt = new Date(
      Date.now() + tierLimits.syncFrequencyHours * 60 * 60 * 1000
    );

    // Update sync status
    await LinkedInSyncStatus.findOneAndUpdate(
      { accountId },
      {
        lastSyncStatus: result.errors.length > 0 ? 'partial' : 'success',
        lastSyncAt: new Date(),
        totalPostsSynced: syncedCount,
        nextSyncAt,
      }
    );

    result.success = true;
    result.postsSynced = syncedCount;

    // Trigger voice analysis if enough posts synced
    if (syncedCount >= 5) {
      try {
        await analyzeUserVoice(userId);
        logger.info(`Voice analysis triggered for user ${userId}`);
      } catch (analysisError) {
        logger.warn('Voice analysis failed after sync:', analysisError);
      }
    }

    logger.info(`LinkedIn sync completed for user ${userId}: ${syncedCount} posts`);
  } catch (error) {
    logger.error('LinkedIn sync error:', error);
    result.errors.push(`Sync failed: ${error}`);

    // Update sync status with error
    await LinkedInSyncStatus.findOneAndUpdate(
      { accountId },
      {
        lastSyncStatus: 'failed',
        lastSyncAt: new Date(),
        $push: {
          syncErrors: {
            error: `${error}`,
            occurredAt: new Date(),
          },
        },
      }
    );
  }

  return result;
}

export default linkedInSyncJob;
