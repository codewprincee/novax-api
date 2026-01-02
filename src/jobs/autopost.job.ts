import { Job } from 'bullmq';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { AutoPost, Post, SocialAccount } from '@/models';
import { logger } from '@/utils/logger';
import { getPublishQueue } from './queue';

// Initialize Gemini client
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY || '');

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
✓ DO: Use short, punchy sentences, specific examples, 1-2 emojis, line breaks
✗ DON'T: Use hashtags, be generic, use corporate speak

## CHARACTER LIMIT: Maximum 280 characters per tweet`;

interface AutoPostJobData {
  type: 'generate' | 'publish' | 'check-scheduled';
  userId?: string;
}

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

// Generate batch content for users who have autopost enabled
async function generateContentForUsers() {
  logger.info('Starting auto-post content generation...');

  const enabledSettings = await AutoPost.find({
    enabled: true,
    topics: { $exists: true, $not: { $size: 0 } },
  }).populate('userId');

  for (const settings of enabledSettings) {
    try {
      // Check if queue is running low (less than 3 pending posts)
      const pendingCount = settings.contentQueue.filter(q => q.status === 'pending').length;

      if (pendingCount >= 5) {
        logger.info(`User ${settings.userId} has ${pendingCount} pending posts, skipping generation`);
        continue;
      }

      const postsToGenerate = 5 - pendingCount; // Top up to 5

      const topicsList = settings.topics.join(', ');
      const pillarsList = settings.contentPillars.join(', ');

      const prompt = `${AUTOPOST_SYSTEM_PROMPT}

---

Generate exactly ${postsToGenerate} unique tweets about: ${topicsList}

Content pillars: ${pillarsList}
Tone: ${settings.tone}
${settings.includeEmojis ? 'Include 1-2 emojis per tweet' : 'No emojis'}

FORMAT:
1) [First tweet]
2) [Second tweet]
...

OUTPUT: Only numbered tweets.`;

      const content = await generateWithGemini(prompt);

      const tweets = content
        .split('\n')
        .map(line => line.trim())
        .filter(line => /^\d+[\.\)\]]/.test(line))
        .map(cleanTweet)
        .filter(tweet => tweet.length > 0 && tweet.length <= 280)
        .slice(0, postsToGenerate);

      if (tweets.length > 0) {
        const newQueueItems = tweets.map((content) => ({
          content,
          generatedAt: new Date(),
          status: 'pending' as const,
        }));

        settings.contentQueue.push(...newQueueItems);
        settings.lastGeneratedAt = new Date();
        settings.totalGenerated += tweets.length;
        await settings.save();

        logger.info(`Generated ${tweets.length} posts for user ${settings.userId}`);
      }
    } catch (err) {
      logger.error(`Error generating for user ${settings.userId}:`, err);
    }
  }
}

// Check and publish scheduled auto-posts
async function publishScheduledPosts() {
  logger.info('Checking for scheduled auto-posts to publish...');

  const now = new Date();
  const publishQueue = getPublishQueue();

  // Find all enabled autopost settings with scheduled items ready to publish
  const settings = await AutoPost.find({
    enabled: true,
    'contentQueue.status': 'scheduled',
    'contentQueue.scheduledFor': { $lte: now },
  });

  for (const setting of settings) {
    const itemsToPublish = setting.contentQueue.filter(
      item => item.status === 'scheduled' &&
              item.scheduledFor &&
              item.scheduledFor <= now &&
              item.postId
    );

    for (const item of itemsToPublish) {
      try {
        // Queue the post for publishing
        await publishQueue.add(
          'publish-autopost',
          {
            postId: item.postId?.toString(),
            userId: setting.userId.toString(),
          },
          {
            delay: 0,
          }
        );

        // Update queue item status
        const queueItem = setting.contentQueue.id(item._id);
        if (queueItem) {
          queueItem.status = 'published';
          queueItem.publishedAt = new Date();
        }

        setting.lastPublishedAt = new Date();
        setting.totalPublished += 1;

        logger.info(`Queued auto-post ${item.postId} for publishing`);
      } catch (err) {
        logger.error(`Error publishing auto-post:`, err);
      }
    }

    await setting.save();
  }
}

// Schedule pending content for posting
async function scheduleContentForUsers() {
  logger.info('Scheduling pending auto-post content...');

  const settings = await AutoPost.find({
    enabled: true,
    'contentQueue.status': 'pending',
  });

  for (const setting of settings) {
    try {
      // Get Twitter account
      const twitterAccount = await SocialAccount.findOne({
        userId: setting.userId,
        platform: 'twitter',
        isActive: true,
      });

      if (!twitterAccount) {
        logger.info(`User ${setting.userId} has no active Twitter account, skipping`);
        continue;
      }

      const pendingItems = setting.contentQueue.filter(
        item => item.status === 'pending'
      );

      const now = new Date();
      let scheduledCount = 0;

      for (const item of pendingItems) {
        // Find next available posting slot
        const nextSlot = getNextPostingSlot(
          setting.postingTimes,
          setting.timezone,
          setting.preferredDays,
          now,
          scheduledCount
        );

        if (!nextSlot) continue;

        // Create the post
        const post = await Post.create({
          userId: setting.userId,
          content: item.content,
          platforms: ['twitter'],
          status: 'scheduled',
          scheduledFor: nextSlot,
          isThread: false,
          threadPosts: [],
          mediaUrls: [],
        });

        // Update queue item
        const queueItem = setting.contentQueue.id(item._id);
        if (queueItem) {
          queueItem.status = 'scheduled';
          queueItem.scheduledFor = nextSlot;
          queueItem.postId = post._id;
        }

        scheduledCount++;

        // Only schedule up to postsPerDay
        if (scheduledCount >= setting.postsPerDay) break;
      }

      await setting.save();

      if (scheduledCount > 0) {
        logger.info(`Scheduled ${scheduledCount} posts for user ${setting.userId}`);
      }
    } catch (err) {
      logger.error(`Error scheduling for user ${setting.userId}:`, err);
    }
  }
}

function getNextPostingSlot(
  postingTimes: string[],
  timezone: string,
  preferredDays: string[],
  startFrom: Date,
  offset: number
): Date | null {
  const dayMap: Record<string, number> = {
    sunday: 0, monday: 1, tuesday: 2, wednesday: 3,
    thursday: 4, friday: 5, saturday: 6,
  };

  let currentDate = new Date(startFrom);
  let slotsFound = 0;

  // Search up to 7 days ahead
  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const checkDate = new Date(currentDate);
    checkDate.setDate(checkDate.getDate() + dayOffset);

    const dayName = Object.keys(dayMap).find(
      d => dayMap[d] === checkDate.getDay()
    ) || '';

    if (!preferredDays.includes(dayName)) continue;

    for (const time of postingTimes) {
      const [hours, minutes] = time.split(':').map(Number);
      const slotDate = new Date(checkDate);
      slotDate.setHours(hours, minutes, 0, 0);

      // Skip past slots
      if (slotDate <= startFrom) continue;

      if (slotsFound === offset) {
        return slotDate;
      }
      slotsFound++;
    }
  }

  return null;
}

export async function autopostJob(job: Job<AutoPostJobData>): Promise<void> {
  const { type } = job.data;

  switch (type) {
    case 'generate':
      await generateContentForUsers();
      break;
    case 'publish':
      await publishScheduledPosts();
      break;
    case 'check-scheduled':
      await scheduleContentForUsers();
      await publishScheduledPosts();
      break;
    default:
      logger.warn(`Unknown autopost job type: ${type}`);
  }
}
