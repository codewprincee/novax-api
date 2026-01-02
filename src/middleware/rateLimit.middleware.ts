import { Request, Response, NextFunction } from 'express';
import { redis } from '../config/redis.js';
import { isRedisConnected } from '../config/redis.js';
import { logger } from '../utils/logger.js';

interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix?: string;
  message?: string;
}

/**
 * Redis-based rate limiting middleware
 * Falls back to allowing requests if Redis is not available
 */
export function rateLimit(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    keyPrefix = 'rl',
    message = 'Too many requests, please try again later',
  } = options;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // Skip rate limiting if Redis is not connected
    if (!isRedisConnected()) {
      next();
      return;
    }

    // Use user ID if authenticated, otherwise use IP
    const identifier = (req.user as any)?._id?.toString() || req.ip || 'unknown';
    const key = `${keyPrefix}:${identifier}`;

    try {
      const current = await redis.incr(key);

      if (current === 1) {
        await redis.pexpire(key, windowMs);
      }

      const ttl = await redis.pttl(key);

      // Set rate limit headers
      res.setHeader('X-RateLimit-Limit', max);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, max - current));
      res.setHeader('X-RateLimit-Reset', Date.now() + ttl);

      if (current > max) {
        res.status(429).json({
          success: false,
          error: 'Rate limit exceeded',
          message,
          retryAfter: Math.ceil(ttl / 1000),
        });
        return;
      }

      next();
    } catch (error) {
      // If Redis fails, allow the request but log the error
      logger.error('Rate limit error:', error);
      next();
    }
  };
}

// Pre-configured rate limiters
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100,
  keyPrefix: 'rl:api',
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  keyPrefix: 'rl:auth',
  message: 'Too many authentication attempts, please try again later',
});

export const aiLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, // 24 hours
  max: 20, // Free tier daily limit
  keyPrefix: 'rl:ai',
  message: 'Daily AI generation limit reached. Upgrade your plan for more.',
});

export const postLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 100,
  keyPrefix: 'rl:post',
});
