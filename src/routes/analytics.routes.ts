import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import * as analyticsController from '../controllers/analytics.controller.js';

const router = Router();

// All routes require authentication
router.use(authenticate);

// Analytics routes
router.get('/overview', analyticsController.getOverview);
router.get('/streak', analyticsController.getStreak);
router.get('/best-times', analyticsController.getBestTimes);
router.get('/growth', analyticsController.getGrowth);
router.get('/top-posts', analyticsController.getTopPosts);
router.get('/posts', analyticsController.getPostsAnalytics);
router.get('/activity', analyticsController.getActivity);
router.get('/cached', analyticsController.getCachedAnalytics);
router.get('/posts/:postId', analyticsController.getPostAnalytics);
router.post('/sync', analyticsController.syncAnalytics);

// Platform-specific analytics
router.get('/twitter', analyticsController.getTwitterAnalytics);
router.get('/linkedin', analyticsController.getLinkedInAnalytics);

export default router;
