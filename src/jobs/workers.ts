import { Worker, Job } from 'bullmq';
import { logger } from '@/utils/logger';
import { publishPostJob } from './publish-post.job';
import { syncAnalyticsJob } from './sync-analytics.job';
import { refreshTokensJob } from './refresh-tokens.job';
import { autopostJob } from './autopost.job';

let publishWorker: Worker | null = null;
let analyticsWorker: Worker | null = null;
let tokenRefreshWorker: Worker | null = null;
let autopostWorker: Worker | null = null;

// Get Redis connection config from environment
function getRedisConnection() {
  const redisUrl = process.env.REDIS_URL;

  if (!redisUrl) {
    logger.warn('REDIS_URL not set - workers will not start');
    throw new Error('REDIS_URL environment variable is required for workers');
  }

  const url = new URL(redisUrl);

  logger.info(`Worker connecting to Redis at ${url.hostname}:${url.port}`);

  return {
    host: url.hostname,
    port: parseInt(url.port) || 6379,
    password: url.password || undefined,
    username: url.username || undefined,
    maxRetriesPerRequest: null,
  };
}

export async function startWorkers() {
  const connection = getRedisConnection();

  // Publish posts worker
  publishWorker = new Worker(
    'publish-posts',
    async (job: Job) => {
      logger.info(`Processing publish job ${job.id}: ${job.name}`);
      return await publishPostJob(job);
    },
    {
      connection,
      concurrency: 5,
      limiter: {
        max: 10,
        duration: 60000,
      },
    }
  );

  publishWorker.on('completed', (job) => {
    logger.info(`Publish job ${job.id} completed successfully`);
  });

  publishWorker.on('failed', (job, err) => {
    logger.error(`Publish job ${job?.id} failed: ${err.message}`);
  });

  publishWorker.on('error', (err) => {
    logger.error('Publish worker error:', err);
  });

  // Analytics sync worker
  analyticsWorker = new Worker(
    'sync-analytics',
    async (job: Job) => {
      logger.info(`Processing analytics job ${job.id}: ${job.name}`);
      return await syncAnalyticsJob(job);
    },
    {
      connection,
      concurrency: 3,
      limiter: {
        max: 5,
        duration: 60000,
      },
    }
  );

  analyticsWorker.on('completed', (job) => {
    logger.info(`Analytics job ${job.id} completed successfully`);
  });

  analyticsWorker.on('failed', (job, err) => {
    logger.error(`Analytics job ${job?.id} failed: ${err.message}`);
  });

  // Token refresh worker
  tokenRefreshWorker = new Worker(
    'refresh-tokens',
    async (job: Job) => {
      logger.info(`Processing token refresh job ${job.id}: ${job.name}`);
      return await refreshTokensJob(job);
    },
    {
      connection,
      concurrency: 2,
    }
  );

  tokenRefreshWorker.on('completed', (job) => {
    logger.info(`Token refresh job ${job.id} completed`);
  });

  tokenRefreshWorker.on('failed', (job, err) => {
    logger.error(`Token refresh job ${job?.id} failed: ${err.message}`);
  });

  // Autopost worker
  autopostWorker = new Worker(
    'autopost',
    async (job: Job) => {
      logger.info(`Processing autopost job ${job.id}: ${job.name}`);
      return await autopostJob(job);
    },
    {
      connection,
      concurrency: 2,
      limiter: {
        max: 5,
        duration: 60000,
      },
    }
  );

  autopostWorker.on('completed', (job) => {
    logger.info(`Autopost job ${job.id} completed`);
  });

  autopostWorker.on('failed', (job, err) => {
    logger.error(`Autopost job ${job?.id} failed: ${err.message}`);
  });

  autopostWorker.on('error', (err) => {
    logger.error('Autopost worker error:', err);
  });

  logger.info('All workers started');
}

export async function stopWorkers() {
  if (publishWorker) await publishWorker.close();
  if (analyticsWorker) await analyticsWorker.close();
  if (tokenRefreshWorker) await tokenRefreshWorker.close();
  if (autopostWorker) await autopostWorker.close();
  logger.info('All workers stopped');
}
