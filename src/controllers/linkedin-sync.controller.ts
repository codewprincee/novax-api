import { Request, Response, NextFunction } from 'express';
import { SocialAccount } from '@/models/SocialAccount';
import { SyncedPost } from '@/models/SyncedPost';
import { LinkedInSyncStatus } from '@/models/LinkedInSyncStatus';
import { success, error } from '@/utils/response';
import { getLinkedInSyncQueue } from '@/jobs/queue';
import { getTierLimitsForUser } from '@/middleware/feature-access.middleware';
import mongoose from 'mongoose';

/**
 * Trigger manual LinkedIn sync
 */
export const triggerSync = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    let { accountId } = req.body;

    // Find LinkedIn account - auto-detect if no accountId provided
    let account;
    if (accountId) {
      account = await SocialAccount.findOne({
        _id: accountId,
        userId: user._id,
        platform: 'linkedin',
      });
    } else {
      // Auto-detect: find user's first LinkedIn account
      account = await SocialAccount.findOne({
        userId: user._id,
        platform: 'linkedin',
      });
      if (account) {
        accountId = account._id.toString();
      }
    }

    if (!account) {
      return error(res, 'LinkedIn account not found. Please connect your LinkedIn account first.', 404);
    }

    // Check if sync is already in progress
    const syncStatus = await LinkedInSyncStatus.findOne({ accountId });
    if (syncStatus?.lastSyncStatus === 'in_progress') {
      return error(res, 'Sync already in progress', 409);
    }

    // Add job to queue
    const queue = getLinkedInSyncQueue();
    const job = await queue.add(
      'manual-sync',
      {
        type: 'single-user',
        userId: user._id.toString(),
        accountId: accountId,
        syncType: 'full',
      },
      {
        priority: 1, // High priority for manual syncs
      }
    );

    // Update status to pending
    await LinkedInSyncStatus.findOneAndUpdate(
      { accountId },
      {
        userId: user._id,
        accountId,
        lastSyncStatus: 'in_progress',
      },
      { upsert: true }
    );

    return success(res, {
      message: 'Sync started',
      jobId: job.id,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Get sync status for user's LinkedIn accounts
 */
export const getSyncStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    // Get all LinkedIn accounts
    const accounts = await SocialAccount.find({
      userId: user._id,
      platform: 'linkedin',
    }).lean();

    // Get sync status for each account
    const statuses = await Promise.all(
      accounts.map(async (account) => {
        const status = await LinkedInSyncStatus.findOne({
          accountId: account._id,
        }).lean();

        return {
          accountId: account._id,
          username: account.username,
          displayName: account.displayName,
          avatarUrl: account.avatarUrl,
          syncEnabled: status?.syncEnabled ?? false,
          lastSyncAt: status?.lastSyncAt,
          lastSyncStatus: status?.lastSyncStatus || 'pending',
          totalPostsSynced: status?.totalPostsSynced || 0,
          nextSyncAt: status?.nextSyncAt,
          recentErrors: status?.syncErrors?.slice(-3) || [],
        };
      })
    );

    // Get tier limits
    const tierLimits = getTierLimitsForUser(user);

    return success(res, {
      accounts: statuses,
      limits: {
        syncedPostsLimit: tierLimits.syncedPostsLimit,
        syncFrequencyHours: tierLimits.syncFrequencyHours,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Get synced posts for a user
 */
export const getSyncedPosts = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { page = 1, limit = 20, accountId, platform } = req.query;

    const pageNum = parseInt(page as string) || 1;
    const limitNum = Math.min(parseInt(limit as string) || 20, 100);

    const query: any = { userId: user._id };

    if (accountId) {
      query.accountId = new mongoose.Types.ObjectId(accountId as string);
    }

    if (platform) {
      query.platform = platform;
    }

    const [posts, total] = await Promise.all([
      SyncedPost.find(query)
        .sort({ publishedAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .populate('accountId', 'username displayName avatarUrl')
        .lean(),
      SyncedPost.countDocuments(query),
    ]);

    return success(res, {
      posts,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Toggle whether a post is used for training
 */
export const togglePostTraining = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;
    const { isUsedForTraining } = req.body;

    const post = await SyncedPost.findOneAndUpdate(
      {
        _id: id,
        userId: user._id,
      },
      { isUsedForTraining },
      { new: true }
    );

    if (!post) {
      return error(res, 'Post not found', 404);
    }

    return success(res, {
      message: isUsedForTraining ? 'Post included in training' : 'Post excluded from training',
      post,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Update sync settings for an account
 */
export const updateSyncSettings = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { accountId, syncEnabled } = req.body;

    // Verify account belongs to user
    const account = await SocialAccount.findOne({
      _id: accountId,
      userId: user._id,
      platform: 'linkedin',
    });

    if (!account) {
      return error(res, 'LinkedIn account not found', 404);
    }

    const status = await LinkedInSyncStatus.findOneAndUpdate(
      { accountId },
      {
        userId: user._id,
        accountId,
        syncEnabled,
        ...(syncEnabled && { nextSyncAt: new Date() }), // Trigger sync soon if enabled
      },
      { upsert: true, new: true }
    );

    return success(res, {
      message: syncEnabled ? 'Sync enabled' : 'Sync disabled',
      status,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Get synced posts count by platform
 */
export const getSyncedPostsCounts = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const counts = await SyncedPost.aggregate([
      { $match: { userId: user._id } },
      {
        $group: {
          _id: '$platform',
          count: { $sum: 1 },
          trainingCount: {
            $sum: { $cond: ['$isUsedForTraining', 1, 0] },
          },
        },
      },
    ]);

    const result: Record<string, { total: number; training: number }> = {};
    for (const item of counts) {
      result[item._id] = {
        total: item.count,
        training: item.trainingCount,
      };
    }

    return success(res, result);
  } catch (err) {
    next(err);
  }
};
