import { Request, Response, NextFunction } from 'express';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { AutoPost, Post, SocialAccount } from '@/models';
import { success, error } from '@/utils/response';
import { z } from 'zod';
import mongoose from 'mongoose';

// Initialize Gemini client
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY || '');

// ============================================================================
// AUTOPOST SYSTEM PROMPT - Generates viral, high-engagement content
// ============================================================================

const AUTOPOST_SYSTEM_PROMPT = `You are an elite Twitter/X content generator that creates viral, high-engagement tweets.

## VOICE & TONE

- Conversational & Authentic: Natural, like talking to a friend
- Direct & No-BS: Short sentences, gets to the point
- Value-Driven: Every post teaches, inspires, or entertains
- Personal Journey: "I discovered", "I learned", "Here's what worked"

## CONTENT PILLARS

Create a mix of:
1. **Insights & Tips (40%)** - Share valuable knowledge
2. **Personal Stories (25%)** - Real experiences with lessons
3. **Contrarian Takes (20%)** - Challenge common beliefs
4. **Motivation (15%)** - Inspire and encourage

## WRITING RULES

✓ DO:
- Use short, punchy sentences
- Include specific examples or numbers when relevant
- Add 1-2 emojis strategically
- Make it easily quotable/shareable
- Use line breaks for readability
- Start with a hook

✗ DON'T:
- Use hashtags (they reduce engagement)
- Be generic or cliche
- Use corporate speak
- Start with "Just" or "So"
- Be preachy or condescending

## TWEET STRUCTURE

[Strong Hook - Stops the scroll]

[Value/Story/Insight - Main content]

[Takeaway or CTA - Optional]

## CHARACTER LIMIT
- Maximum 280 characters per tweet
- Aim for 180-250 chars for optimal engagement`;

// ============================================================================
// VALIDATION SCHEMAS
// ============================================================================

const updateSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  topics: z.array(z.string().max(100)).max(10).optional(),
  contentPillars: z.array(z.string()).optional(),
  tone: z.enum(['professional', 'casual', 'witty', 'inspirational', 'educational']).optional(),
  postsPerDay: z.number().min(1).max(10).optional(),
  postingTimes: z.array(z.string()).max(10).optional(),
  timezone: z.string().optional(),
  preferredDays: z.array(z.string()).optional(),
  includeHashtags: z.boolean().optional(),
  includeEmojis: z.boolean().optional(),
});

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

async function generateWithGemini(prompt: string): Promise<string> {
  const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

  const result = await model.generateContent({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.9,
      topP: 0.95,
      maxOutputTokens: 4096,
    },
  });

  return result.response.text();
}

function cleanTweet(tweet: string): string {
  return tweet
    .replace(/^\d+[\.\)\/]\s*/i, '')
    .replace(/^["'`]|["'`]$/g, '')
    .replace(/^(Tweet|Post)[:\s]*/i, '')
    .replace(/#\w+\s*/g, '')
    .trim();
}

function getNextPostingSlots(
  postingTimes: string[],
  timezone: string,
  preferredDays: string[],
  count: number
): Date[] {
  const slots: Date[] = [];
  const now = new Date();
  const dayMap: Record<string, number> = {
    sunday: 0, monday: 1, tuesday: 2, wednesday: 3,
    thursday: 4, friday: 5, saturday: 6,
  };

  let currentDate = new Date(now);
  let slotsFound = 0;

  while (slotsFound < count) {
    const dayName = Object.keys(dayMap).find(
      d => dayMap[d] === currentDate.getDay()
    ) || '';

    if (preferredDays.includes(dayName)) {
      for (const time of postingTimes) {
        if (slotsFound >= count) break;

        const [hours, minutes] = time.split(':').map(Number);
        const slotDate = new Date(currentDate);
        slotDate.setHours(hours, minutes, 0, 0);

        if (slotDate > now) {
          slots.push(slotDate);
          slotsFound++;
        }
      }
    }

    currentDate.setDate(currentDate.getDate() + 1);
    currentDate.setHours(0, 0, 0, 0);
  }

  return slots;
}

// ============================================================================
// CONTROLLER FUNCTIONS
// ============================================================================

export const getSettings = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    let autoPostSettings = await AutoPost.findOne({ userId: user._id });

    if (!autoPostSettings) {
      autoPostSettings = await AutoPost.create({
        userId: user._id,
        enabled: false,
        topics: [],
        contentPillars: ['insights', 'tips', 'behind-the-scenes', 'motivation'],
        tone: 'casual',
        postsPerDay: 3,
        postingTimes: ['09:00', '13:00', '18:00'],
        timezone: user.timezone || 'UTC',
        preferredDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
        includeHashtags: false,
        includeEmojis: true,
      });
    }

    return success(res, autoPostSettings);
  } catch (err) {
    next(err);
  }
};

export const updateSettings = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const validated = updateSettingsSchema.parse(req.body);

    let autoPostSettings = await AutoPost.findOne({ userId: user._id });

    if (!autoPostSettings) {
      autoPostSettings = new AutoPost({
        userId: user._id,
        ...validated,
      });
    } else {
      Object.assign(autoPostSettings, validated);
    }

    await autoPostSettings.save();

    return success(res, autoPostSettings);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    next(err);
  }
};

export const generateBatch = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { count = 10 } = req.body;

    // Get user's auto-post settings
    let settings = await AutoPost.findOne({ userId: user._id });
    if (!settings) {
      return error(res, 'Please configure auto-post settings first', 400);
    }

    if (settings.topics.length === 0) {
      return error(res, 'Please add at least one topic to generate content', 400);
    }

    // Generate prompts based on topics and content pillars
    const topicsList = settings.topics.join(', ');
    const pillarsList = settings.contentPillars.join(', ');

    const prompt = `${AUTOPOST_SYSTEM_PROMPT}

---

Generate exactly ${count} unique, high-quality tweets about these topics: ${topicsList}

Content pillars to cover: ${pillarsList}

Tone: ${settings.tone}
${settings.includeEmojis ? 'Include 1-2 strategic emojis per tweet' : 'No emojis'}
${settings.includeHashtags ? 'Add 1-2 relevant hashtags at the end' : 'No hashtags'}

REQUIREMENTS:
- Each tweet must be unique and standalone
- Maximum 280 characters each
- Mix different content types (insights, stories, tips, motivation)
- Make each one engaging and shareable
- Number them 1-${count}

FORMAT:
1) [First tweet here]
2) [Second tweet here]
...and so on

OUTPUT: Only the numbered tweets. Nothing else.`;

    const content = await generateWithGemini(prompt);

    // Parse tweets from response
    const tweets = content
      .split('\n')
      .map(line => line.trim())
      .filter(line => /^\d+[\.\)\]]/.test(line))
      .map(cleanTweet)
      .filter(tweet => tweet.length > 0 && tweet.length <= 280)
      .slice(0, count);

    if (tweets.length === 0) {
      return error(res, 'Failed to generate tweets. Please try again.', 500);
    }

    // Get posting slots
    const slots = getNextPostingSlots(
      settings.postingTimes,
      settings.timezone,
      settings.preferredDays,
      tweets.length
    );

    // Add tweets to content queue
    const newQueueItems = tweets.map((content, index) => ({
      content,
      generatedAt: new Date(),
      status: 'pending' as const,
      scheduledFor: slots[index] || undefined,
    }));

    settings.contentQueue.push(...newQueueItems);
    settings.lastGeneratedAt = new Date();
    settings.totalGenerated += tweets.length;
    await settings.save();

    return success(res, {
      generated: tweets.length,
      tweets,
      scheduledSlots: slots,
      message: `Successfully generated ${tweets.length} tweets`,
    });
  } catch (err) {
    console.error('Batch generation error:', err);
    next(err);
  }
};

export const getQueue = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const settings = await AutoPost.findOne({ userId: user._id });
    if (!settings) {
      return success(res, { queue: [], stats: null });
    }

    const queue = settings.contentQueue
      .filter(item => item.status !== 'published')
      .sort((a, b) => {
        if (!a.scheduledFor) return 1;
        if (!b.scheduledFor) return -1;
        return a.scheduledFor.getTime() - b.scheduledFor.getTime();
      });

    const stats = {
      pending: settings.contentQueue.filter(q => q.status === 'pending').length,
      scheduled: settings.contentQueue.filter(q => q.status === 'scheduled').length,
      published: settings.totalPublished,
      total: settings.totalGenerated,
    };

    return success(res, { queue, stats });
  } catch (err) {
    next(err);
  }
};

export const scheduleQueue = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const settings = await AutoPost.findOne({ userId: user._id });
    if (!settings) {
      return error(res, 'No auto-post settings found', 404);
    }

    // Get Twitter account
    const twitterAccount = await SocialAccount.findOne({
      userId: user._id,
      platform: 'twitter',
    });

    if (!twitterAccount) {
      return error(res, 'Please connect a Twitter account first', 400);
    }

    const pendingItems = settings.contentQueue.filter(
      item => item.status === 'pending' && item.scheduledFor
    );

    if (pendingItems.length === 0) {
      return error(res, 'No pending items to schedule', 400);
    }

    // Create posts for each pending item
    const createdPosts = [];
    for (const item of pendingItems) {
      const post = await Post.create({
        userId: user._id,
        content: item.content,
        platforms: ['twitter'],
        status: 'scheduled',
        scheduledFor: item.scheduledFor,
        isThread: false,
        threadPosts: [],
        mediaUrls: [],
      });

      createdPosts.push(post);

      // Update queue item status
      const queueItem = settings.contentQueue.id(item._id);
      if (queueItem) {
        queueItem.status = 'scheduled';
        queueItem.postId = post._id;
      }
    }

    await settings.save();

    return success(res, {
      scheduled: createdPosts.length,
      message: `Successfully scheduled ${createdPosts.length} posts`,
    });
  } catch (err) {
    next(err);
  }
};

export const removeFromQueue = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { itemId } = req.params;

    const settings = await AutoPost.findOne({ userId: user._id });
    if (!settings) {
      return error(res, 'No auto-post settings found', 404);
    }

    const itemIndex = settings.contentQueue.findIndex(
      item => item._id?.toString() === itemId
    );

    if (itemIndex === -1) {
      return error(res, 'Queue item not found', 404);
    }

    settings.contentQueue.splice(itemIndex, 1);
    await settings.save();

    return success(res, { message: 'Item removed from queue' });
  } catch (err) {
    next(err);
  }
};

export const editQueueItem = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { itemId } = req.params;
    const { content, scheduledFor } = req.body;

    const settings = await AutoPost.findOne({ userId: user._id });
    if (!settings) {
      return error(res, 'No auto-post settings found', 404);
    }

    const item = settings.contentQueue.id(itemId);
    if (!item) {
      return error(res, 'Queue item not found', 404);
    }

    if (content) item.content = content;
    if (scheduledFor) item.scheduledFor = new Date(scheduledFor);

    await settings.save();

    return success(res, { message: 'Queue item updated', item });
  } catch (err) {
    next(err);
  }
};

export const clearQueue = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const settings = await AutoPost.findOne({ userId: user._id });
    if (!settings) {
      return error(res, 'No auto-post settings found', 404);
    }

    // Keep only published items for history - remove non-published items in reverse order
    for (let i = settings.contentQueue.length - 1; i >= 0; i--) {
      if (settings.contentQueue[i].status !== 'published') {
        settings.contentQueue.splice(i, 1);
      }
    }
    await settings.save();

    return success(res, { message: 'Queue cleared' });
  } catch (err) {
    next(err);
  }
};

export const getStats = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const settings = await AutoPost.findOne({ userId: user._id });
    if (!settings) {
      return success(res, {
        enabled: false,
        totalGenerated: 0,
        totalPublished: 0,
        queueSize: 0,
        lastGeneratedAt: null,
        lastPublishedAt: null,
      });
    }

    return success(res, {
      enabled: settings.enabled,
      totalGenerated: settings.totalGenerated,
      totalPublished: settings.totalPublished,
      queueSize: settings.contentQueue.filter(q => q.status !== 'published').length,
      lastGeneratedAt: settings.lastGeneratedAt,
      lastPublishedAt: settings.lastPublishedAt,
    });
  } catch (err) {
    next(err);
  }
};

// Regenerate a single item in the queue
export const regenerateItem = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { itemId } = req.params;

    const settings = await AutoPost.findOne({ userId: user._id });
    if (!settings) {
      return error(res, 'No auto-post settings found', 404);
    }

    const item = settings.contentQueue.id(itemId);
    if (!item) {
      return error(res, 'Queue item not found', 404);
    }

    if (settings.topics.length === 0) {
      return error(res, 'Please add topics to generate content', 400);
    }

    const topicsList = settings.topics.join(', ');

    const prompt = `${AUTOPOST_SYSTEM_PROMPT}

---

Generate 1 unique, high-quality tweet about these topics: ${topicsList}

Tone: ${settings.tone}
${settings.includeEmojis ? 'Include 1-2 strategic emojis' : 'No emojis'}

REQUIREMENTS:
- Maximum 280 characters
- Engaging and shareable
- Different from: "${item.content}"

OUTPUT: Just the tweet. Nothing else.`;

    const content = await generateWithGemini(prompt);
    const newContent = cleanTweet(content);

    if (newContent.length === 0 || newContent.length > 280) {
      return error(res, 'Failed to regenerate. Please try again.', 500);
    }

    item.content = newContent;
    item.generatedAt = new Date();
    await settings.save();

    return success(res, { message: 'Item regenerated', content: newContent });
  } catch (err) {
    next(err);
  }
};
