import { Request, Response, NextFunction } from 'express';
import { TIER_FEATURE_LIMITS, ITierFeatureLimits, getMinimumTierForFeature } from '@/config/tier-limits';

/**
 * Middleware to check if user has access to a specific feature
 */
export function requireFeature(feature: keyof ITierFeatureLimits) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.user as any;

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const tier = user.tier || 'free';
    const tierLimits = TIER_FEATURE_LIMITS[tier] || TIER_FEATURE_LIMITS.free;
    const featureValue = tierLimits[feature];

    // Check if feature is enabled
    const hasAccess = typeof featureValue === 'boolean' ? featureValue : featureValue > 0;

    if (!hasAccess) {
      const requiredTier = getMinimumTierForFeature(feature);
      return res.status(403).json({
        success: false,
        error: 'Feature not available',
        message: `This feature requires ${requiredTier} tier or higher.`,
        requiredTier,
        currentTier: tier,
        upgradeUrl: '/dashboard/pricing',
      });
    }

    // Attach tier limits to request for use in controller
    (req as any).tierLimits = tierLimits;

    next();
  };
}

/**
 * Middleware to check multiple features at once
 */
export function requireFeatures(features: (keyof ITierFeatureLimits)[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.user as any;

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const tier = user.tier || 'free';
    const tierLimits = TIER_FEATURE_LIMITS[tier] || TIER_FEATURE_LIMITS.free;

    const missingFeatures: string[] = [];

    for (const feature of features) {
      const featureValue = tierLimits[feature];
      const hasAccess = typeof featureValue === 'boolean' ? featureValue : featureValue > 0;

      if (!hasAccess) {
        missingFeatures.push(feature);
      }
    }

    if (missingFeatures.length > 0) {
      const highestTierNeeded = missingFeatures
        .map(f => getMinimumTierForFeature(f as keyof ITierFeatureLimits))
        .reduce((highest, current) => {
          const tiers = ['free', 'starter', 'creator', 'pro', 'agency'];
          return tiers.indexOf(current) > tiers.indexOf(highest) ? current : highest;
        }, 'free');

      return res.status(403).json({
        success: false,
        error: 'Features not available',
        message: `This action requires ${highestTierNeeded} tier or higher.`,
        missingFeatures,
        requiredTier: highestTierNeeded,
        currentTier: tier,
        upgradeUrl: '/dashboard/pricing',
      });
    }

    (req as any).tierLimits = tierLimits;
    next();
  };
}

/**
 * Get tier limits for current user (to be used in controllers)
 */
export function getTierLimitsForUser(user: any): ITierFeatureLimits {
  const tier = user?.tier || 'free';
  return TIER_FEATURE_LIMITS[tier] || TIER_FEATURE_LIMITS.free;
}
