import { Request, Response, NextFunction } from 'express';
import { User, Post } from '../models/index.js';
import { PLAN_LIMITS } from '../config/limits.js';
import { error } from '../utils/response.js';

/**
 * Check if user has reached their monthly post limit
 */
export const checkPostLimit = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const user = req.user as any;

        // Get user's tier
        const userData = await User.findById(user._id).select('tier').lean();
        const tier = (userData?.tier || 'free') as keyof typeof PLAN_LIMITS;

        // If tier is not in PLAN_LIMITS, default to free
        const limit = PLAN_LIMITS[tier]?.postsPerMonth ?? PLAN_LIMITS.free.postsPerMonth;

        // -1 means unlimited
        if (limit === -1) {
            return next();
        }

        // Count posts this month
        const startOfMonth = new Date();
        startOfMonth.setDate(1);
        startOfMonth.setHours(0, 0, 0, 0);

        const postsThisMonth = await Post.countDocuments({
            userId: user._id,
            createdAt: { $gte: startOfMonth },
        });

        if (postsThisMonth >= limit) {
            return error(res, 'Monthly post limit reached. Please upgrade your plan.', 403, {
                code: 'LIMIT_REACHED',
                limit,
                usage: postsThisMonth,
                upgradeUrl: '/dashboard/pricing'
            });
        }

        next();
    } catch (err) {
        next(err);
    }
};

/**
 * Check if user has reached their monthly AI generation limit
 */
export const checkAILimit = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const user = req.user as any;

        // Get user's tier and usage
        const userData = await User.findById(user._id).select('tier aiUsage').lean();
        const tier = (userData?.tier || 'free') as keyof typeof PLAN_LIMITS;

        const limit = PLAN_LIMITS[tier]?.aiGenerationsPerMonth ?? PLAN_LIMITS.free.aiGenerationsPerMonth;

        // -1 means unlimited
        if (limit === -1) {
            return next();
        }

        const aiUsage = userData?.aiUsage || { generationsUsed: 0, lastResetDate: new Date() };

        // Check if AI usage should be reset (monthly)
        const lastReset = new Date(aiUsage.lastResetDate || 0);
        const shouldResetAI = lastReset.getMonth() !== new Date().getMonth() ||
            lastReset.getFullYear() !== new Date().getFullYear();

        const usage = shouldResetAI ? 0 : aiUsage.generationsUsed;

        if (usage >= limit) {
            return error(res, 'Monthly AI generation limit reached. Please upgrade your plan.', 403, {
                code: 'LIMIT_REACHED',
                limit,
                usage,
                upgradeUrl: '/dashboard/pricing'
            });
        }

        // Attach usage info to request for controller to update increment
        (req as any).aiUsage = {
            current: usage,
            shouldReset: shouldResetAI
        };

        next();
    } catch (err) {
        next(err);
    }
};
