import { Request, Response, NextFunction } from 'express';
import { Analytics, Post, SocialAccount } from '@/models';
import { success, error } from '@/utils/response';

export const getOverview = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { startDate, endDate, platform } = req.query;

    // Default to last 30 days
    const end = endDate ? new Date(endDate as string) : new Date();
    const start = startDate ? new Date(startDate as string) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Build query for analytics
    const analyticsQuery: any = {
      userId: user._id,
      date: { $gte: start, $lte: end },
    };
    if (platform) analyticsQuery.platform = platform;

    // Get analytics data
    const analytics = await Analytics.find(analyticsQuery).sort({ date: 1 }).lean();

    // Aggregate totals
    const totals = analytics.reduce(
      (acc, record) => ({
        impressions: acc.impressions + (record.impressions || 0),
        engagements: acc.engagements + (record.engagements || 0),
        likes: acc.likes + (record.likes || 0),
        retweets: acc.retweets + (record.retweets || 0),
        replies: acc.replies + (record.replies || 0),
        clicks: acc.clicks + (record.clicks || 0),
        followers: record.followers || acc.followers, // Use latest
        following: record.following || acc.following,
      }),
      { impressions: 0, engagements: 0, likes: 0, retweets: 0, replies: 0, clicks: 0, followers: 0, following: 0 }
    );

    // Calculate engagement rate
    const engagementRate = totals.impressions > 0
      ? ((totals.engagements / totals.impressions) * 100).toFixed(2)
      : '0.00';

    // Get post counts
    const postQuery: any = {
      userId: user._id,
      createdAt: { $gte: start, $lte: end },
      status: 'published',
    };
    if (platform) postQuery.platforms = platform;

    const postsCount = await Post.countDocuments(postQuery);

    // Get previous period for comparison
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - (end.getTime() - start.getTime()));

    const prevAnalyticsQuery: any = {
      userId: user._id,
      date: { $gte: prevStart, $lte: prevEnd },
    };
    if (platform) prevAnalyticsQuery.platform = platform;

    const prevAnalytics = await Analytics.find(prevAnalyticsQuery).lean();

    const prevTotals = prevAnalytics.reduce(
      (acc, record) => ({
        impressions: acc.impressions + (record.impressions || 0),
        engagements: acc.engagements + (record.engagements || 0),
      }),
      { impressions: 0, engagements: 0 }
    );

    // Calculate changes
    const impressionChange = prevTotals.impressions > 0
      ? (((totals.impressions - prevTotals.impressions) / prevTotals.impressions) * 100).toFixed(1)
      : '0.0';

    const engagementChange = prevTotals.engagements > 0
      ? (((totals.engagements - prevTotals.engagements) / prevTotals.engagements) * 100).toFixed(1)
      : '0.0';

    return success(res, {
      period: { start, end },
      totals: {
        ...totals,
        engagementRate,
        postsCount,
      },
      changes: {
        impressions: impressionChange,
        engagements: engagementChange,
      },
      chartData: analytics,
    });
  } catch (err) {
    next(err);
  }
};

export const getPostAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { postId } = req.params;

    const post = await Post.findOne({ _id: postId, userId: user._id });

    if (!post) {
      return error(res, 'Post not found', 404);
    }

    // Get analytics for this specific post
    const analytics = await Analytics.findOne({
      userId: user._id,
      postId: post._id,
    }).lean();

    return success(res, {
      post,
      analytics: analytics || {
        impressions: 0,
        engagements: 0,
        likes: 0,
        retweets: 0,
        replies: 0,
        clicks: 0,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const getBestTimes = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { platform } = req.query;

    // Get published posts with their analytics
    const postQuery: any = {
      userId: user._id,
      status: 'published',
      publishedAt: { $exists: true },
    };
    if (platform) postQuery.platforms = platform;

    const posts = await Post.find(postQuery)
      .select('publishedAt platforms')
      .lean();

    // Get analytics for these posts
    const postIds = posts.map(p => p._id);
    const analytics = await Analytics.find({
      userId: user._id,
      postId: { $in: postIds },
    }).lean();

    // Map analytics to posts
    const analyticsMap = new Map(analytics.map(a => [a.postId?.toString(), a]));

    // Analyze by hour and day
    const hourlyStats: { [key: number]: { total: number; count: number } } = {};
    const dailyStats: { [key: number]: { total: number; count: number } } = {};

    for (const post of posts) {
      if (!post.publishedAt) continue;

      const date = new Date(post.publishedAt);
      const hour = date.getHours();
      const day = date.getDay();

      const postAnalytics = analyticsMap.get(post._id.toString());
      const engagement = postAnalytics?.engagements || 0;

      // Hourly
      if (!hourlyStats[hour]) hourlyStats[hour] = { total: 0, count: 0 };
      hourlyStats[hour].total += engagement;
      hourlyStats[hour].count += 1;

      // Daily
      if (!dailyStats[day]) dailyStats[day] = { total: 0, count: 0 };
      dailyStats[day].total += engagement;
      dailyStats[day].count += 1;
    }

    // Calculate averages and find best times
    const hourlyAverages = Object.entries(hourlyStats)
      .map(([hour, stats]) => ({
        hour: parseInt(hour),
        average: stats.count > 0 ? stats.total / stats.count : 0,
        postCount: stats.count,
      }))
      .sort((a, b) => b.average - a.average);

    const dailyAverages = Object.entries(dailyStats)
      .map(([day, stats]) => ({
        day: parseInt(day),
        dayName: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][parseInt(day)],
        average: stats.count > 0 ? stats.total / stats.count : 0,
        postCount: stats.count,
      }))
      .sort((a, b) => b.average - a.average);

    // Get top 5 best hours and days
    const bestHours = hourlyAverages.slice(0, 5);
    const bestDays = dailyAverages.slice(0, 3);

    return success(res, {
      bestHours,
      bestDays,
      hourlyBreakdown: hourlyAverages,
      dailyBreakdown: dailyAverages,
      totalPostsAnalyzed: posts.length,
    });
  } catch (err) {
    next(err);
  }
};

export const getGrowth = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { startDate, endDate, platform } = req.query;

    // Default to last 30 days
    const end = endDate ? new Date(endDate as string) : new Date();
    const start = startDate ? new Date(startDate as string) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Build query
    const query: any = {
      userId: user._id,
      date: { $gte: start, $lte: end },
    };
    if (platform) query.platform = platform;

    // Get follower data over time
    const analytics = await Analytics.find(query)
      .select('date followers following platform')
      .sort({ date: 1 })
      .lean();

    // Group by date
    const growthData = analytics.reduce((acc: any[], record) => {
      const dateStr = record.date.toISOString().split('T')[0];
      const existing = acc.find(d => d.date === dateStr);

      if (existing) {
        existing.followers = Math.max(existing.followers, record.followers || 0);
        existing.following = Math.max(existing.following, record.following || 0);
      } else {
        acc.push({
          date: dateStr,
          followers: record.followers || 0,
          following: record.following || 0,
        });
      }

      return acc;
    }, []);

    // Calculate growth rate
    const firstRecord = growthData[0];
    const lastRecord = growthData[growthData.length - 1];

    const followerGrowth = firstRecord && lastRecord && firstRecord.followers > 0
      ? (((lastRecord.followers - firstRecord.followers) / firstRecord.followers) * 100).toFixed(2)
      : '0.00';

    return success(res, {
      period: { start, end },
      currentFollowers: lastRecord?.followers || 0,
      followerGrowth,
      growthData,
    });
  } catch (err) {
    next(err);
  }
};

export const getTopPosts = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { startDate, endDate, platform, sortBy = 'engagements', limit = '10' } = req.query;

    // Default to last 30 days
    const end = endDate ? new Date(endDate as string) : new Date();
    const start = startDate ? new Date(startDate as string) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Get analytics with post data
    const query: any = {
      userId: user._id,
      date: { $gte: start, $lte: end },
      postId: { $exists: true },
    };
    if (platform) query.platform = platform;

    const sortField = ['impressions', 'engagements', 'likes', 'retweets', 'clicks'].includes(sortBy as string)
      ? sortBy
      : 'engagements';

    const analytics = await Analytics.find(query)
      .sort({ [sortField as string]: -1 })
      .limit(parseInt(limit as string))
      .populate('postId', 'content platforms publishedAt mediaUrls')
      .lean();

    const topPosts = analytics.map(a => ({
      post: a.postId,
      metrics: {
        impressions: a.impressions,
        engagements: a.engagements,
        likes: a.likes,
        retweets: a.retweets,
        replies: a.replies,
        clicks: a.clicks,
      },
      platform: a.platform,
      date: a.date,
    }));

    return success(res, {
      topPosts,
      sortedBy: sortField,
      period: { start, end },
    });
  } catch (err) {
    next(err);
  }
};

export const syncAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { platform } = req.query;

    // Get connected accounts
    const accountQuery: any = { userId: user._id, isActive: true };
    if (platform) accountQuery.platform = platform;

    const accounts = await SocialAccount.find(accountQuery);

    if (accounts.length === 0) {
      return error(res, 'No connected accounts found', 400);
    }

    // Queue analytics sync job
    // This would typically be handled by a background job
    // For now, return a message indicating sync has been initiated

    return success(res, {
      message: 'Analytics sync initiated',
      accounts: accounts.map(a => ({ platform: a.platform, username: a.username })),
    });
  } catch (err) {
    next(err);
  }
};

export const getTwitterAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { startDate, endDate } = req.query;

    const end = endDate ? new Date(endDate as string) : new Date();
    const start = startDate ? new Date(startDate as string) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

    const analytics = await Analytics.find({
      userId: user._id,
      platform: 'twitter',
      date: { $gte: start, $lte: end },
    }).sort({ date: 1 }).lean();

    const totals = analytics.reduce(
      (acc, record) => ({
        impressions: acc.impressions + (record.impressions || 0),
        engagements: acc.engagements + (record.engagements || 0),
        likes: acc.likes + (record.likes || 0),
        retweets: acc.retweets + (record.retweets || 0),
        replies: acc.replies + (record.replies || 0),
        followers: record.followers || acc.followers,
      }),
      { impressions: 0, engagements: 0, likes: 0, retweets: 0, replies: 0, followers: 0 }
    );

    return success(res, {
      platform: 'twitter',
      period: { start, end },
      totals,
      chartData: analytics,
    });
  } catch (err) {
    next(err);
  }
};

export const getLinkedInAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { startDate, endDate } = req.query;

    const end = endDate ? new Date(endDate as string) : new Date();
    const start = startDate ? new Date(startDate as string) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

    const analytics = await Analytics.find({
      userId: user._id,
      platform: 'linkedin',
      date: { $gte: start, $lte: end },
    }).sort({ date: 1 }).lean();

    const totals = analytics.reduce(
      (acc, record) => ({
        impressions: acc.impressions + (record.impressions || 0),
        engagements: acc.engagements + (record.engagements || 0),
        likes: acc.likes + (record.likes || 0),
        clicks: acc.clicks + (record.clicks || 0),
        followers: record.followers || acc.followers,
      }),
      { impressions: 0, engagements: 0, likes: 0, clicks: 0, followers: 0 }
    );

    return success(res, {
      platform: 'linkedin',
      period: { start, end },
      totals,
      chartData: analytics,
    });
  } catch (err) {
    next(err);
  }
};

export const getStreak = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    // Get all published posts sorted by date
    const posts = await Post.find({
      userId: user._id,
      status: 'published',
    })
      .sort({ publishedAt: -1 })
      .select('publishedAt')
      .lean();

    if (posts.length === 0) {
      return success(res, {
        currentStreak: 0,
        longestStreak: 0,
        lastPostDate: null,
        totalPostingDays: 0,
      });
    }

    // Calculate streak based on consecutive days with posts
    let currentStreak = 0;
    let longestStreak = 0;
    let tempStreak = 1;
    const postingDays = new Set<string>();

    // Track unique posting days
    posts.forEach(post => {
      if (post.publishedAt) {
        const dayKey = post.publishedAt.toISOString().split('T')[0];
        postingDays.add(dayKey);
      }
    });

    // Convert to sorted array
    const sortedDays = Array.from(postingDays).sort().reverse();

    // Check if today or yesterday had posts for current streak
    const today = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

    if (sortedDays[0] === today || sortedDays[0] === yesterday) {
      currentStreak = 1;
      for (let i = 1; i < sortedDays.length; i++) {
        const currentDay = new Date(sortedDays[i - 1]);
        const prevDay = new Date(sortedDays[i]);
        const diffDays = Math.round((currentDay.getTime() - prevDay.getTime()) / 86400000);

        if (diffDays === 1) {
          currentStreak++;
        } else {
          break;
        }
      }
    }

    // Calculate longest streak
    for (let i = 1; i < sortedDays.length; i++) {
      const currentDay = new Date(sortedDays[i - 1]);
      const prevDay = new Date(sortedDays[i]);
      const diffDays = Math.round((currentDay.getTime() - prevDay.getTime()) / 86400000);

      if (diffDays === 1) {
        tempStreak++;
      } else {
        longestStreak = Math.max(longestStreak, tempStreak);
        tempStreak = 1;
      }
    }
    longestStreak = Math.max(longestStreak, tempStreak, currentStreak);

    return success(res, {
      currentStreak,
      longestStreak,
      lastPostDate: posts[0]?.publishedAt || null,
      totalPostingDays: postingDays.size,
    });
  } catch (err) {
    next(err);
  }
};

// Get analytics for all posts (aggregated)
export const getPostsAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { startDate, endDate } = req.query;

    const end = endDate ? new Date(endDate as string) : new Date();
    const start = startDate ? new Date(startDate as string) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Get posts in date range
    const posts = await Post.find({
      userId: user._id,
      status: 'published',
      publishedAt: { $gte: start, $lte: end },
    })
      .sort({ publishedAt: -1 })
      .lean();

    // Get analytics for these posts
    const postIds = posts.map(p => p._id);
    const analytics = await Analytics.find({
      userId: user._id,
      postId: { $in: postIds },
    }).lean();

    // Map analytics to posts
    const analyticsMap = new Map(analytics.map(a => [a.postId?.toString(), a]));

    const postsWithAnalytics = posts.map(post => ({
      ...post,
      analytics: analyticsMap.get(post._id.toString()) || {
        impressions: 0,
        engagements: 0,
        likes: 0,
        retweets: 0,
        replies: 0,
        clicks: 0,
      },
    }));

    return success(res, {
      posts: postsWithAnalytics,
      period: { start, end },
      totalPosts: posts.length,
    });
  } catch (err) {
    next(err);
  }
};

// Get posting activity (calendar heatmap data)
export const getActivity = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    // Get last 365 days of activity
    const end = new Date();
    const start = new Date(end.getTime() - 365 * 24 * 60 * 60 * 1000);

    const posts = await Post.find({
      userId: user._id,
      status: 'published',
      publishedAt: { $gte: start, $lte: end },
    })
      .select('publishedAt platforms')
      .lean();

    // Group by date
    const activityMap: { [key: string]: number } = {};

    posts.forEach(post => {
      if (post.publishedAt) {
        const dateKey = post.publishedAt.toISOString().split('T')[0];
        activityMap[dateKey] = (activityMap[dateKey] || 0) + 1;
      }
    });

    // Convert to array format for calendar heatmap
    const activity = Object.entries(activityMap).map(([date, count]) => ({
      date,
      count,
    }));

    return success(res, {
      activity,
      totalPosts: posts.length,
      period: { start, end },
    });
  } catch (err) {
    next(err);
  }
};

// Get cached/quick analytics (for dashboard)
export const getCachedAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    // Get quick stats for dashboard
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const last7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    // Count posts
    const [postsThisMonth, postsLast7Days, totalPublished, scheduled] = await Promise.all([
      Post.countDocuments({
        userId: user._id,
        status: 'published',
        publishedAt: { $gte: startOfMonth },
      }),
      Post.countDocuments({
        userId: user._id,
        status: 'published',
        publishedAt: { $gte: last7Days },
      }),
      Post.countDocuments({
        userId: user._id,
        status: 'published',
      }),
      Post.countDocuments({
        userId: user._id,
        status: 'scheduled',
      }),
    ]);

    // Get recent analytics
    const recentAnalytics = await Analytics.find({
      userId: user._id,
      date: { $gte: last7Days },
    }).lean();

    const totals = recentAnalytics.reduce(
      (acc, record) => ({
        impressions: acc.impressions + (record.impressions || 0),
        engagements: acc.engagements + (record.engagements || 0),
      }),
      { impressions: 0, engagements: 0 }
    );

    return success(res, {
      posts: {
        thisMonth: postsThisMonth,
        last7Days: postsLast7Days,
        totalPublished,
        scheduled,
      },
      engagement: {
        impressions: totals.impressions,
        engagements: totals.engagements,
        engagementRate: totals.impressions > 0
          ? ((totals.engagements / totals.impressions) * 100).toFixed(2)
          : '0.00',
      },
      lastUpdated: new Date(),
    });
  } catch (err) {
    next(err);
  }
};
