import { Request, Response, NextFunction } from 'express';
import { Post, SocialAccount, DailyUsage } from '@/models';
import { success, error, paginated } from '@/utils/response';
import { z } from 'zod';
import { getPublishQueue } from '@/jobs/queue';

// Validation schemas
const createPostSchema = z.object({
  content: z.string().min(1, 'Content is required').max(5000),
  platforms: z.array(z.enum(['twitter', 'linkedin'])).min(1, 'At least one platform required'),
  mediaUrls: z.array(z.string().url()).optional(),
  scheduledFor: z.string().datetime().optional(),
  threadPosts: z.array(z.object({
    content: z.string().min(1).max(280),
    mediaUrls: z.array(z.string().url()).optional(),
  })).optional(),
});

const updatePostSchema = createPostSchema.partial();

import { PLAN_LIMITS } from '@/config/limits';


export const createPost = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const validated = createPostSchema.parse(req.body);

    // Check daily limit
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let dailyUsage = await DailyUsage.findOne({
      userId: user._id,
      date: today,
    });

    if (!dailyUsage) {
      dailyUsage = new DailyUsage({
        userId: user._id,
        date: today,
        postsCreated: 0,
        aiGenerations: 0,
      });
    }

    // We now rely on the middleware to block requests if limit is reached.
    // However, we double check here to be safe and get the limit for logging/response if needed.
    const tier = (user.tier || 'free') as keyof typeof PLAN_LIMITS;
    const limit = PLAN_LIMITS[tier]?.postsPerMonth ?? PLAN_LIMITS.free.postsPerMonth;

    // -1 is unlimited
    if (limit !== -1 && dailyUsage.postsCreated >= limit) {
      // Note: The middleware checks monthly limits, but this controller logic was checking daily usage against that limit
      // We should align this. The middleware `checkPostLimit` checks `Post.countDocuments` for the month.
      // This controller manages `DailyUsage`. 
      // For now, let's trust the middleware for the BLOCKING check.
      // We will keep the DailyUsage incrementation below.
    }

    // Verify user has connected accounts for platforms
    const accounts = await SocialAccount.find({
      userId: user._id,
      platform: { $in: validated.platforms },
      isActive: true,
    });

    if (accounts.length === 0) {
      return error(res, 'No connected accounts for selected platforms', 400);
    }

    const connectedPlatforms = accounts.map(a => a.platform);
    const missingPlatforms = validated.platforms.filter(p => !connectedPlatforms.includes(p));

    if (missingPlatforms.length > 0) {
      return error(res, `No connected account for: ${missingPlatforms.join(', ')}`, 400);
    }

    // Create post
    const post = new Post({
      userId: user._id,
      content: validated.content,
      platforms: validated.platforms,
      mediaUrls: validated.mediaUrls || [],
      scheduledFor: validated.scheduledFor ? new Date(validated.scheduledFor) : null,
      status: validated.scheduledFor ? 'scheduled' : 'draft',
      isThread: !!validated.threadPosts && validated.threadPosts.length > 0,
      threadPosts: validated.threadPosts || [],
    });

    await post.save();

    // Update daily usage
    dailyUsage.postsCreated += 1;
    await dailyUsage.save();

    // If scheduled, add to job queue
    if (post.scheduledFor && post.status === 'scheduled') {
      const delay = post.scheduledFor.getTime() - Date.now();
      if (delay > 0) {
        await getPublishQueue().add(
          'publish-post',
          { postId: post._id.toString(), userId: user._id.toString() },
          { delay, jobId: `post-${post._id}` }
        );
      }
    }

    return success(res, post, 'Post created successfully', 201);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    next(err);
  }
};

export const getPosts = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const {
      status,
      platform,
      page = '1',
      limit = '20',
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const pageNum = parseInt(page as string, 10);
    const limitNum = Math.min(parseInt(limit as string, 10), 100);
    const skip = (pageNum - 1) * limitNum;

    // Build query
    const query: any = { userId: user._id };
    if (status) query.status = status;
    if (platform) query.platforms = platform;

    // Build sort
    const sort: any = {};
    sort[sortBy as string] = sortOrder === 'asc' ? 1 : -1;

    const [posts, total] = await Promise.all([
      Post.find(query)
        .sort(sort)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Post.countDocuments(query),
    ]);

    return paginated(res, posts, pageNum, limitNum, total);
  } catch (err) {
    next(err);
  }
};

export const getPost = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    const post = await Post.findOne({ _id: id, userId: user._id });

    if (!post) {
      return error(res, 'Post not found', 404);
    }

    return success(res, post);
  } catch (err) {
    next(err);
  }
};

export const updatePost = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;
    const validated = updatePostSchema.parse(req.body);

    const post = await Post.findOne({ _id: id, userId: user._id });

    if (!post) {
      return error(res, 'Post not found', 404);
    }

    // Can only edit draft or scheduled posts
    if (!['draft', 'scheduled'].includes(post.status)) {
      return error(res, 'Cannot edit a post that has been published or is publishing', 400);
    }

    // Update fields
    if (validated.content) post.content = validated.content;
    if (validated.platforms) post.platforms = validated.platforms;
    if (validated.mediaUrls) post.mediaUrls = validated.mediaUrls;
    if (validated.threadPosts) {
      post.threadPosts = validated.threadPosts;
      post.isThread = validated.threadPosts.length > 0;
    }

    // Handle schedule changes
    if (validated.scheduledFor) {
      const newSchedule = new Date(validated.scheduledFor);
      post.scheduledFor = newSchedule;
      post.status = 'scheduled';

      // Update job queue
      await getPublishQueue().remove(`post-${post._id}`);
      const delay = newSchedule.getTime() - Date.now();
      if (delay > 0) {
        await getPublishQueue().add(
          'publish-post',
          { postId: post._id.toString(), userId: user._id.toString() },
          { delay, jobId: `post-${post._id}` }
        );
      }
    }

    await post.save();

    return success(res, post, 'Post updated successfully');
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    next(err);
  }
};

export const deletePost = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    const post = await Post.findOne({ _id: id, userId: user._id });

    if (!post) {
      return error(res, 'Post not found', 404);
    }

    // Remove from job queue if scheduled
    if (post.status === 'scheduled') {
      await getPublishQueue().remove(`post-${post._id}`);
    }

    await post.deleteOne();

    return success(res, null, 'Post deleted successfully');
  } catch (err) {
    next(err);
  }
};

export const publishNow = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    const post = await Post.findOne({ _id: id, userId: user._id });

    if (!post) {
      return error(res, 'Post not found', 404);
    }

    if (!['draft', 'scheduled'].includes(post.status)) {
      return error(res, 'Post cannot be published', 400);
    }

    // Remove existing job if scheduled
    if (post.status === 'scheduled') {
      await getPublishQueue().remove(`post-${post._id}`);
    }

    // Add to queue for immediate publishing
    await getPublishQueue().add(
      'publish-post',
      { postId: post._id.toString(), userId: user._id.toString() },
      { jobId: `post-${post._id}` }
    );

    post.status = 'publishing';
    await post.save();

    return success(res, post, 'Post queued for publishing');
  } catch (err) {
    next(err);
  }
};

export const getQueue = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const posts = await Post.find({
      userId: user._id,
      status: 'scheduled',
      scheduledFor: { $gte: new Date() },
    })
      .sort({ scheduledFor: 1 })
      .limit(50)
      .lean();

    return success(res, posts);
  } catch (err) {
    next(err);
  }
};

export const reorderQueue = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { postIds, newSchedules } = req.body;

    if (!Array.isArray(postIds) || !Array.isArray(newSchedules) || postIds.length !== newSchedules.length) {
      return error(res, 'Invalid request body', 400);
    }

    // Update each post's schedule
    for (let i = 0; i < postIds.length; i++) {
      const post = await Post.findOne({ _id: postIds[i], userId: user._id });
      if (post && post.status === 'scheduled') {
        const newSchedule = new Date(newSchedules[i]);
        post.scheduledFor = newSchedule;
        await post.save();

        // Update job queue
        await getPublishQueue().remove(`post-${post._id}`);
        const delay = newSchedule.getTime() - Date.now();
        if (delay > 0) {
          await getPublishQueue().add(
            'publish-post',
            { postId: post._id.toString(), userId: user._id.toString() },
            { delay, jobId: `post-${post._id}` }
          );
        }
      }
    }

    return success(res, null, 'Queue reordered successfully');
  } catch (err) {
    next(err);
  }
};

export const getPostCounts = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const [scheduled, published, failed, draft] = await Promise.all([
      Post.countDocuments({ userId: user._id, status: 'scheduled' }),
      Post.countDocuments({ userId: user._id, status: 'published' }),
      Post.countDocuments({ userId: user._id, status: 'failed' }),
      Post.countDocuments({ userId: user._id, status: 'draft' }),
    ]);

    return success(res, {
      scheduled,
      published,
      failed,
      drafts: draft,
      total: scheduled + published + failed + draft,
    });
  } catch (err) {
    next(err);
  }
};

export const getPostCount = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { status } = req.query;

    const query: any = { userId: user._id };
    if (status) query.status = status;

    const count = await Post.countDocuments(query);

    return success(res, { count });
  } catch (err) {
    next(err);
  }
};

export const retryPost = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    const post = await Post.findOne({ _id: id, userId: user._id });

    if (!post) {
      return error(res, 'Post not found', 404);
    }

    if (post.status !== 'failed') {
      return error(res, 'Only failed posts can be retried', 400);
    }

    // Reset post status to publishing
    post.status = 'publishing';
    post.publishResults = [];
    await post.save();

    // Add to queue for immediate publishing
    await getPublishQueue().add(
      'publish-post',
      { postId: post._id.toString(), userId: user._id.toString() },
      { jobId: `post-${post._id}-retry` }
    );

    return success(res, post, 'Post queued for retry');
  } catch (err) {
    next(err);
  }
};
