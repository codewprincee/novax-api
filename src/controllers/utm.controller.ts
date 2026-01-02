import { Request, Response, NextFunction } from 'express';
import { success, error } from '@/utils/response';
import * as utmService from '@/services/utm.service';
import { LinkClick } from '@/models/LinkClick';

/**
 * Generate a UTM-tagged URL
 */
export const generateUTM = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { url, source, medium, campaign, content, term, platform } = req.body;

    if (!url) {
      return error(res, 'URL is required', 400);
    }

    // Validate URL
    try {
      new URL(url);
    } catch {
      return error(res, 'Invalid URL format', 400);
    }

    const utmUrl = utmService.generateUTMUrl({
      url,
      source,
      medium,
      campaign,
      content,
      term,
      platform,
    });

    // Create tracking record
    const utmParams = {
      source: source || platform || 'social',
      medium: medium || 'social',
      campaign: campaign || utmService.generateCampaignName(url),
      content,
      term,
    };

    await utmService.createLinkTracking(
      user._id.toString(),
      url,
      utmParams
    );

    return success(res, {
      originalUrl: url,
      utmUrl,
      utmParams,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Auto-tag all links in content
 */
export const autoTagLinks = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { content, platform, campaign, postId } = req.body;

    if (!content) {
      return error(res, 'Content is required', 400);
    }

    if (!platform) {
      return error(res, 'Platform is required', 400);
    }

    // Extract original links
    const originalLinks = utmService.extractLinksFromContent(content);

    // Tag all links
    const taggedContent = utmService.autoTagLinksInContent(
      content,
      platform,
      campaign,
      postId
    );

    // Extract tagged links
    const taggedLinks = utmService.extractLinksFromContent(taggedContent);

    // Create tracking records for each link
    for (let i = 0; i < originalLinks.length; i++) {
      const originalUrl = originalLinks[i];
      const utmParams = utmService.parseUTMParams(taggedLinks[i]);

      if (utmParams) {
        await utmService.createLinkTracking(
          user._id.toString(),
          originalUrl,
          utmParams,
          postId
        );
      }
    }

    return success(res, {
      originalContent: content,
      taggedContent,
      linksTagged: originalLinks.length,
      links: originalLinks.map((original, i) => ({
        original,
        tagged: taggedLinks[i],
      })),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Get link analytics
 */
export const getLinkAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { startDate, endDate, postId, limit } = req.query;

    const analytics = await utmService.getLinkAnalytics(user._id.toString(), {
      startDate: startDate ? new Date(startDate as string) : undefined,
      endDate: endDate ? new Date(endDate as string) : undefined,
      postId: postId as string,
      limit: limit ? parseInt(limit as string) : 50,
    });

    return success(res, analytics);
  } catch (err) {
    next(err);
  }
};

/**
 * Get analytics for a specific link
 */
export const getLinkDetails = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    const link = await LinkClick.findOne({
      _id: id,
      userId: user._id,
    }).lean();

    if (!link) {
      return error(res, 'Link not found', 404);
    }

    return success(res, link);
  } catch (err) {
    next(err);
  }
};

/**
 * Track a click (webhook endpoint)
 */
export const trackClick = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { linkId, isUnique } = req.body;

    if (!linkId) {
      return error(res, 'Link ID is required', 400);
    }

    await utmService.recordClick(linkId, isUnique);

    return success(res, { message: 'Click recorded' });
  } catch (err) {
    next(err);
  }
};

/**
 * Delete a link tracking record
 */
export const deleteLink = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    const result = await LinkClick.deleteOne({
      _id: id,
      userId: user._id,
    });

    if (result.deletedCount === 0) {
      return error(res, 'Link not found', 404);
    }

    return success(res, { message: 'Link deleted' });
  } catch (err) {
    next(err);
  }
};
