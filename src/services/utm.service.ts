import { LinkClick, ILinkClick } from '@/models/LinkClick';
import mongoose from 'mongoose';

export interface UTMParams {
  source: string;
  medium: string;
  campaign: string;
  content?: string;
  term?: string;
}

export interface GenerateUTMOptions {
  url: string;
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  term?: string;
  platform?: 'twitter' | 'linkedin';
  postId?: string;
}

/**
 * Generate a UTM-tagged URL
 */
export function generateUTMUrl(options: GenerateUTMOptions): string {
  const {
    url,
    source,
    medium = 'social',
    campaign,
    content,
    term,
    platform,
    postId,
  } = options;

  try {
    const urlObj = new URL(url);

    // Set UTM parameters
    urlObj.searchParams.set('utm_source', source || platform || 'social');
    urlObj.searchParams.set('utm_medium', medium);

    if (campaign) {
      urlObj.searchParams.set('utm_campaign', campaign);
    } else if (postId) {
      urlObj.searchParams.set('utm_campaign', `post_${postId}`);
    }

    if (content) {
      urlObj.searchParams.set('utm_content', content);
    }

    if (term) {
      urlObj.searchParams.set('utm_term', term);
    }

    return urlObj.toString();
  } catch (error) {
    // If URL parsing fails, append params manually
    const params = new URLSearchParams();
    params.set('utm_source', source || platform || 'social');
    params.set('utm_medium', medium);
    if (campaign) params.set('utm_campaign', campaign);
    if (content) params.set('utm_content', content);
    if (term) params.set('utm_term', term);

    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}${params.toString()}`;
  }
}

/**
 * Parse UTM parameters from a URL
 */
export function parseUTMParams(url: string): UTMParams | null {
  try {
    const urlObj = new URL(url);
    const source = urlObj.searchParams.get('utm_source');
    const medium = urlObj.searchParams.get('utm_medium');
    const campaign = urlObj.searchParams.get('utm_campaign');

    if (!source || !medium || !campaign) {
      return null;
    }

    return {
      source,
      medium,
      campaign,
      content: urlObj.searchParams.get('utm_content') || undefined,
      term: urlObj.searchParams.get('utm_term') || undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Auto-detect and tag all links in content
 */
export function autoTagLinksInContent(
  content: string,
  platform: 'twitter' | 'linkedin',
  campaign?: string,
  postId?: string
): string {
  // URL regex pattern
  const urlPattern = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

  return content.replace(urlPattern, (url) => {
    // Skip if already has UTM params
    if (url.includes('utm_source') || url.includes('utm_medium')) {
      return url;
    }

    return generateUTMUrl({
      url,
      platform,
      campaign,
      postId,
    });
  });
}

/**
 * Extract all links from content
 */
export function extractLinksFromContent(content: string): string[] {
  const urlPattern = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
  return content.match(urlPattern) || [];
}

/**
 * Create or update a link tracking record
 */
export async function createLinkTracking(
  userId: string,
  originalUrl: string,
  utmParams: UTMParams,
  postId?: string
): Promise<ILinkClick> {
  const linkClick = await LinkClick.findOneAndUpdate(
    {
      userId: new mongoose.Types.ObjectId(userId),
      originalUrl,
    },
    {
      userId: new mongoose.Types.ObjectId(userId),
      postId: postId ? new mongoose.Types.ObjectId(postId) : undefined,
      originalUrl,
      utmParams,
    },
    { upsert: true, new: true }
  );

  return linkClick;
}

/**
 * Record a link click
 */
export async function recordClick(
  linkId: string,
  isUnique: boolean = false
): Promise<void> {
  const today = new Date().toISOString().split('T')[0];

  const updateOps: any = {
    $inc: { clickCount: 1 },
    $set: { lastClickedAt: new Date() },
  };

  if (isUnique) {
    updateOps.$inc.uniqueClicks = 1;
  }

  await LinkClick.findByIdAndUpdate(linkId, {
    ...updateOps,
    $inc: {
      ...updateOps.$inc,
      [`clicksByDate.${today}`]: 1,
    },
  });
}

/**
 * Get link analytics for a user
 */
export async function getLinkAnalytics(
  userId: string,
  options: {
    startDate?: Date;
    endDate?: Date;
    postId?: string;
    limit?: number;
  } = {}
): Promise<{
  totalClicks: number;
  totalUniqueClicks: number;
  links: any[];
  topLinks: any[];
}> {
  const { startDate, endDate, postId, limit = 50 } = options;

  const query: any = { userId: new mongoose.Types.ObjectId(userId) };

  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = startDate;
    if (endDate) query.createdAt.$lte = endDate;
  }

  if (postId) {
    query.postId = new mongoose.Types.ObjectId(postId);
  }

  const links = await LinkClick.find(query)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  const topLinks = await LinkClick.find(query)
    .sort({ clickCount: -1 })
    .limit(10)
    .lean();

  const aggregation = await LinkClick.aggregate([
    { $match: query },
    {
      $group: {
        _id: null,
        totalClicks: { $sum: '$clickCount' },
        totalUniqueClicks: { $sum: '$uniqueClicks' },
      },
    },
  ]);

  const totals = aggregation[0] || { totalClicks: 0, totalUniqueClicks: 0 };

  return {
    totalClicks: totals.totalClicks,
    totalUniqueClicks: totals.totalUniqueClicks,
    links,
    topLinks,
  };
}

/**
 * Generate campaign name from content
 */
export function generateCampaignName(content: string, maxLength: number = 50): string {
  // Extract first meaningful words
  const words = content
    .replace(/[#@]\w+/g, '') // Remove hashtags and mentions
    .replace(/https?:\/\/\S+/g, '') // Remove URLs
    .replace(/[^\w\s]/g, '') // Remove special chars
    .trim()
    .split(/\s+/)
    .filter(w => w.length > 2)
    .slice(0, 5);

  let campaign = words.join('_').toLowerCase();

  if (campaign.length > maxLength) {
    campaign = campaign.substring(0, maxLength);
  }

  // Add timestamp for uniqueness
  const timestamp = Date.now().toString(36);
  return `${campaign}_${timestamp}`;
}
