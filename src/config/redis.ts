import Redis from 'ioredis';
import { logger } from '../utils/logger.js';

let redis: Redis;
let redisConnected = false;

export async function connectRedis(): Promise<void> {
  let redisUrl = process.env.REDIS_URL;

  if (!redisUrl) {
    logger.warn('REDIS_URL not set - running without job queue');
    redisConnected = false;
    return;
  }

  // Add redis:// protocol if missing
  if (!redisUrl.startsWith('redis://') && !redisUrl.startsWith('rediss://')) {
    redisUrl = `redis://${redisUrl}`;
  }

  return new Promise((resolve) => {
    let hasResolved = false;

    const redisOptions: any = {
      maxRetriesPerRequest: null, // Required for BullMQ
      enableReadyCheck: false,
      retryStrategy: (times: number) => {
        if (times > 3) {
          if (!hasResolved) {
            hasResolved = true;
            logger.warn('Redis connection failed - running without job queue');
            resolve();
          }
          return null;
        }
        return Math.min(times * 500, 2000);
      },
    };

    // Add password if provided
    if (process.env.REDIS_PASSWORD) {
      redisOptions.password = process.env.REDIS_PASSWORD;
    }

    try {
      redis = new Redis(redisUrl, redisOptions);

      redis.on('error', (err) => {
        if (!redisConnected && !hasResolved) {
          logger.warn(`Redis error: ${err.message}`);
        }
      });

      redis.on('connect', () => {
        redisConnected = true;
        if (!hasResolved) {
          hasResolved = true;
          logger.info('Redis connected successfully');
          resolve();
        }
      });

      // Timeout after 5 seconds
      setTimeout(() => {
        if (!hasResolved) {
          hasResolved = true;
          logger.warn('Redis connection timeout - running without job queue');
          resolve();
        }
      }, 5000);

    } catch (err: any) {
      logger.warn(`Redis init error: ${err.message} - running without job queue`);
      hasResolved = true;
      resolve();
    }
  });
}

export function isRedisConnected(): boolean {
  return redisConnected;
}

export async function disconnectRedis(): Promise<void> {
  if (redis) {
    await redis.quit();
    logger.info('Redis disconnected');
  }
}

export { redis };
