// Tier-based feature access configuration

export interface ITierFeatureLimits {
  // LinkedIn Sync Features
  linkedInSync: boolean;
  syncedPostsLimit: number;
  syncFrequencyHours: number;

  // Voice Learning Features
  voiceAnalysis: boolean;
  voiceAnalysisPerDay: number;

  // AI Generation Features
  hookGenerator: boolean;
  hookGenerationsPerDay: number;
  ctaGenerator: boolean;
  ctaGenerationsPerDay: number;
  carouselGenerator: boolean;
  carouselGenerationsPerDay: number;
  engagementPrediction: boolean;
  engagementPredictionsPerDay: number;

  // UTM & Traffic Features
  utmTracking: boolean;
  linkTrackingLimit: number;

  // General AI Limits
  aiGenerationsPerDay: number;
}

export const TIER_FEATURE_LIMITS: Record<string, ITierFeatureLimits> = {
  free: {
    linkedInSync: false,
    syncedPostsLimit: 0,
    syncFrequencyHours: 0,
    voiceAnalysis: false,
    voiceAnalysisPerDay: 0,
    hookGenerator: false,
    hookGenerationsPerDay: 0,
    ctaGenerator: false,
    ctaGenerationsPerDay: 0,
    carouselGenerator: false,
    carouselGenerationsPerDay: 0,
    engagementPrediction: false,
    engagementPredictionsPerDay: 0,
    utmTracking: false,
    linkTrackingLimit: 0,
    aiGenerationsPerDay: 5,
  },
  starter: {
    linkedInSync: false,
    syncedPostsLimit: 0,
    syncFrequencyHours: 0,
    voiceAnalysis: false,
    voiceAnalysisPerDay: 0,
    hookGenerator: false,
    hookGenerationsPerDay: 0,
    ctaGenerator: false,
    ctaGenerationsPerDay: 0,
    carouselGenerator: false,
    carouselGenerationsPerDay: 0,
    engagementPrediction: false,
    engagementPredictionsPerDay: 0,
    utmTracking: true,
    linkTrackingLimit: 50,
    aiGenerationsPerDay: 50,
  },
  creator: {
    linkedInSync: true,
    syncedPostsLimit: 30,
    syncFrequencyHours: 24,
    voiceAnalysis: true,
    voiceAnalysisPerDay: 3,
    hookGenerator: true,
    hookGenerationsPerDay: 20,
    ctaGenerator: true,
    ctaGenerationsPerDay: 20,
    carouselGenerator: false,
    carouselGenerationsPerDay: 0,
    engagementPrediction: false,
    engagementPredictionsPerDay: 0,
    utmTracking: true,
    linkTrackingLimit: 200,
    aiGenerationsPerDay: 200,
  },
  pro: {
    linkedInSync: true,
    syncedPostsLimit: 100,
    syncFrequencyHours: 12,
    voiceAnalysis: true,
    voiceAnalysisPerDay: 10,
    hookGenerator: true,
    hookGenerationsPerDay: 100,
    ctaGenerator: true,
    ctaGenerationsPerDay: 100,
    carouselGenerator: true,
    carouselGenerationsPerDay: 20,
    engagementPrediction: true,
    engagementPredictionsPerDay: 50,
    utmTracking: true,
    linkTrackingLimit: 1000,
    aiGenerationsPerDay: 1000,
  },
  agency: {
    linkedInSync: true,
    syncedPostsLimit: 500,
    syncFrequencyHours: 6,
    voiceAnalysis: true,
    voiceAnalysisPerDay: 999999,
    hookGenerator: true,
    hookGenerationsPerDay: 999999,
    ctaGenerator: true,
    ctaGenerationsPerDay: 999999,
    carouselGenerator: true,
    carouselGenerationsPerDay: 999999,
    engagementPrediction: true,
    engagementPredictionsPerDay: 999999,
    utmTracking: true,
    linkTrackingLimit: 999999,
    aiGenerationsPerDay: 999999,
  },
};

// Helper function to get tier limits
export function getTierLimits(tier: string): ITierFeatureLimits {
  return TIER_FEATURE_LIMITS[tier] || TIER_FEATURE_LIMITS.free;
}

// Helper to check if feature is available for tier
export function hasFeatureAccess(tier: string, feature: keyof ITierFeatureLimits): boolean {
  const limits = getTierLimits(tier);
  const value = limits[feature];
  return typeof value === 'boolean' ? value : value > 0;
}

// Get minimum tier required for a feature
export function getMinimumTierForFeature(feature: keyof ITierFeatureLimits): string {
  const tiers = ['free', 'starter', 'creator', 'pro', 'agency'];

  for (const tier of tiers) {
    if (hasFeatureAccess(tier, feature)) {
      return tier;
    }
  }

  return 'agency';
}
