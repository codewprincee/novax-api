import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { User } from '../models/index.js';
import { Post } from '../models/index.js';
import { success, error } from '../utils/response.js';

const router = Router();

router.use(authenticate);

import { PLAN_LIMITS } from '../config/limits.js';

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    // Get user's tier
    const userData = await User.findById(user._id).select('tier aiUsage socialAccounts').lean();
    const tier = (userData?.tier || 'free') as keyof typeof PLAN_LIMITS;
    const limits = PLAN_LIMITS[tier] || PLAN_LIMITS.free;

    // Count posts this month
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const postsThisMonth = await Post.countDocuments({
      userId: user._id,
      createdAt: { $gte: startOfMonth },
    });

    // Get AI usage
    const aiUsage = userData?.aiUsage || { generationsUsed: 0, lastResetDate: new Date() };

    // Check if AI usage should be reset (monthly)
    const lastReset = new Date(aiUsage.lastResetDate || 0);
    const shouldResetAI = lastReset.getMonth() !== new Date().getMonth() ||
      lastReset.getFullYear() !== new Date().getFullYear();

    const aiGenerationsUsed = shouldResetAI ? 0 : aiUsage.generationsUsed;

    // Count connected social accounts
    const socialAccountsCount = userData?.socialAccounts?.length || 0;

    return success(res, {
      tier,
      limits,
      usage: {
        postsThisMonth,
        aiGenerationsUsed,
        socialAccounts: socialAccountsCount,
      },
      remaining: {
        posts: limits.postsPerMonth === -1 ? -1 : Math.max(0, limits.postsPerMonth - postsThisMonth),
        aiGenerations: limits.aiGenerationsPerMonth === -1 ? -1 : Math.max(0, limits.aiGenerationsPerMonth - aiGenerationsUsed),
        socialAccounts: Math.max(0, limits.socialAccounts - socialAccountsCount),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
