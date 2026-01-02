import { Queue, QueueEvents } from 'bullmq';
import { logger } from '@/utils/logger';

// Redis connection options - created lazily from environment
function getRedisConnection() {
  const redisUrl = process.env.REDIS_URL;

  if (!redisUrl) {
    logger.warn('REDIS_URL not set - queues will not work');
    throw new Error('REDIS_URL environment variable is required for job queues');
  }

  // Parse the URL to extract connection details
  const url = new URL(redisUrl);

  logger.info(`Queue connecting to Redis at ${url.hostname}:${url.port}`);

  return {
    host: url.hostname,
    port: parseInt(url.port) || 6379,
    password: url.password || undefined,
    username: url.username || undefined,
    maxRetriesPerRequest: null,
  };
}

// Lazy initialization of queues
let publishQueue: Queue | null = null;
let analyticsQueue: Queue | null = null;
let tokenRefreshQueue: Queue | null = null;
let autopostQueue: Queue | null = null;
let linkedInSyncQueue: Queue | null = null;
let publishQueueEvents: QueueEvents | null = null;
let analyticsQueueEvents: QueueEvents | null = null;
let autopostQueueEvents: QueueEvents | null = null;
let linkedInSyncQueueEvents: QueueEvents | null = null;

export function getPublishQueue(): Queue {
  if (!publishQueue) {
    publishQueue = new Queue('publish-posts', {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: {
          count: 1000,
          age: 24 * 60 * 60,
        },
        removeOnFail: {
          count: 500,
          age: 7 * 24 * 60 * 60,
        },
      },
    });
  }
  return publishQueue;
}

export function getAnalyticsQueue(): Queue {
  if (!analyticsQueue) {
    analyticsQueue = new Queue('sync-analytics', {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 10000,
        },
        removeOnComplete: {
          count: 100,
          age: 12 * 60 * 60,
        },
        removeOnFail: {
          count: 100,
          age: 24 * 60 * 60,
        },
      },
    });
  }
  return analyticsQueue;
}

export function getTokenRefreshQueue(): Queue {
  if (!tokenRefreshQueue) {
    tokenRefreshQueue = new Queue('refresh-tokens', {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 30000,
        },
        removeOnComplete: true,
        removeOnFail: {
          count: 50,
        },
      },
    });
  }
  return tokenRefreshQueue;
}

export function getAutopostQueue(): Queue {
  if (!autopostQueue) {
    autopostQueue = new Queue('autopost', {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 60000,
        },
        removeOnComplete: {
          count: 100,
          age: 24 * 60 * 60,
        },
        removeOnFail: {
          count: 50,
          age: 7 * 24 * 60 * 60,
        },
      },
    });
  }
  return autopostQueue;
}

export function getLinkedInSyncQueue(): Queue {
  if (!linkedInSyncQueue) {
    linkedInSyncQueue = new Queue('linkedin-sync', {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 60000, // 1 minute base delay
        },
        removeOnComplete: {
          count: 100,
          age: 24 * 60 * 60,
        },
        removeOnFail: {
          count: 50,
          age: 7 * 24 * 60 * 60,
        },
      },
    });
  }
  return linkedInSyncQueue;
}

function initQueueEvents() {
  if (!publishQueueEvents) {
    publishQueueEvents = new QueueEvents('publish-posts', { connection: getRedisConnection() });
    publishQueueEvents.on('completed', ({ jobId }) => {
      logger.info(`Publish job ${jobId} completed`);
    });
    publishQueueEvents.on('failed', ({ jobId, failedReason }) => {
      logger.error(`Publish job ${jobId} failed: ${failedReason}`);
    });
  }

  if (!analyticsQueueEvents) {
    analyticsQueueEvents = new QueueEvents('sync-analytics', { connection: getRedisConnection() });
    analyticsQueueEvents.on('completed', ({ jobId }) => {
      logger.info(`Analytics sync job ${jobId} completed`);
    });
    analyticsQueueEvents.on('failed', ({ jobId, failedReason }) => {
      logger.error(`Analytics sync job ${jobId} failed: ${failedReason}`);
    });
  }

  if (!autopostQueueEvents) {
    autopostQueueEvents = new QueueEvents('autopost', { connection: getRedisConnection() });
    autopostQueueEvents.on('completed', ({ jobId }) => {
      logger.info(`Autopost job ${jobId} completed`);
    });
    autopostQueueEvents.on('failed', ({ jobId, failedReason }) => {
      logger.error(`Autopost job ${jobId} failed: ${failedReason}`);
    });
  }

  if (!linkedInSyncQueueEvents) {
    linkedInSyncQueueEvents = new QueueEvents('linkedin-sync', { connection: getRedisConnection() });
    linkedInSyncQueueEvents.on('completed', ({ jobId }) => {
      logger.info(`LinkedIn sync job ${jobId} completed`);
    });
    linkedInSyncQueueEvents.on('failed', ({ jobId, failedReason }) => {
      logger.error(`LinkedIn sync job ${jobId} failed: ${failedReason}`);
    });
  }
}

// Helper to add recurring analytics sync jobs
export async function scheduleRecurringJobs() {
  try {
    initQueueEvents();

    const analytics = getAnalyticsQueue();
    const tokenRefresh = getTokenRefreshQueue();
    const autopost = getAutopostQueue();

    // Check if recurring jobs already exist
    const existingAnalyticsJobs = await analytics.getRepeatableJobs();
    const hasDailySync = existingAnalyticsJobs.some(job => job.name === 'daily-analytics-sync');

    if (!hasDailySync) {
      await analytics.add(
        'daily-analytics-sync',
        { type: 'all-users' },
        {
          repeat: {
            pattern: '0 */6 * * *',
          },
        }
      );
      logger.info('Scheduled recurring analytics sync job');
    }

    // Token refresh check every hour
    const existingTokenJobs = await tokenRefresh.getRepeatableJobs();
    const hasTokenRefresh = existingTokenJobs.some(job => job.name === 'check-expiring-tokens');

    if (!hasTokenRefresh) {
      await tokenRefresh.add(
        'check-expiring-tokens',
        { type: 'check-all' },
        {
          repeat: {
            pattern: '0 * * * *',
          },
        }
      );
      logger.info('Scheduled recurring token refresh check');
    }

    // Autopost jobs
    const existingAutopostJobs = await autopost.getRepeatableJobs();

    // Generate content every 6 hours (at midnight, 6am, noon, 6pm)
    const hasAutopostGenerate = existingAutopostJobs.some(job => job.name === 'autopost-generate');
    if (!hasAutopostGenerate) {
      await autopost.add(
        'autopost-generate',
        { type: 'generate' },
        {
          repeat: {
            pattern: '0 0,6,12,18 * * *',
          },
        }
      );
      logger.info('Scheduled recurring autopost content generation');
    }

    // Check and publish scheduled posts every 5 minutes
    const hasAutopostPublish = existingAutopostJobs.some(job => job.name === 'autopost-check-scheduled');
    if (!hasAutopostPublish) {
      await autopost.add(
        'autopost-check-scheduled',
        { type: 'check-scheduled' },
        {
          repeat: {
            pattern: '*/5 * * * *',
          },
        }
      );
      logger.info('Scheduled recurring autopost publish check');
    }

    // LinkedIn sync every 12 hours
    const linkedInSync = getLinkedInSyncQueue();
    const existingLinkedInSyncJobs = await linkedInSync.getRepeatableJobs();
    const hasLinkedInSync = existingLinkedInSyncJobs.some(job => job.name === 'periodic-linkedin-sync');

    if (!hasLinkedInSync) {
      await linkedInSync.add(
        'periodic-linkedin-sync',
        { type: 'all-users' },
        {
          repeat: {
            pattern: '0 */12 * * *', // Every 12 hours
          },
        }
      );
      logger.info('Scheduled recurring LinkedIn sync job');
    }
  } catch (error) {
    logger.error('Failed to schedule recurring jobs:', error);
  }
}

// Clean up gracefully
export async function closeQueues() {
  try {
    if (publishQueue) await publishQueue.close();
    if (analyticsQueue) await analyticsQueue.close();
    if (tokenRefreshQueue) await tokenRefreshQueue.close();
    if (autopostQueue) await autopostQueue.close();
    if (linkedInSyncQueue) await linkedInSyncQueue.close();
    if (publishQueueEvents) await publishQueueEvents.close();
    if (analyticsQueueEvents) await analyticsQueueEvents.close();
    if (autopostQueueEvents) await autopostQueueEvents.close();
    if (linkedInSyncQueueEvents) await linkedInSyncQueueEvents.close();
    logger.info('All queues closed');
  } catch (error) {
    logger.error('Error closing queues:', error);
  }
}

// Export for backward compatibility
export { publishQueue, analyticsQueue, tokenRefreshQueue, autopostQueue, linkedInSyncQueue };
