import 'dotenv/config';
import { app } from './app.js';
import { connectDatabase } from './config/database.js';
import { connectRedis, isRedisConnected } from './config/redis.js';
import { startWorkers, stopWorkers } from './jobs/workers.js';
import { scheduleRecurringJobs, closeQueues } from './jobs/queue.js';
import { logger } from './utils/logger.js';

const PORT = process.env.PORT || 5000;

async function bootstrap() {
  try {
    // Connect to MongoDB
    await connectDatabase();
    logger.info('MongoDB connected');

    // Connect to Redis (optional - will warn if not available)
    await connectRedis();

    // Start background job workers only if Redis is connected
    if (isRedisConnected()) {
      await startWorkers();
      logger.info('Job workers started');

      // Schedule recurring jobs
      await scheduleRecurringJobs();
      logger.info('Recurring jobs scheduled');
    } else {
      logger.warn('Skipping job workers - Redis not available');
    }

    // Start Express server
    app.listen(PORT, () => {
      logger.info(`Server running on port ${PORT}`);
      logger.info(`Environment: ${process.env.NODE_ENV}`);
      logger.info(`API URL: http://localhost:${PORT}/api/v1`);
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Graceful shutdown
async function gracefulShutdown() {
  logger.info('Shutting down gracefully...');
  if (isRedisConnected()) {
    await stopWorkers();
    await closeQueues();
  }
  process.exit(0);
}

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

bootstrap();
