import { Router } from 'express';
import authRoutes from './auth.routes.js';
import postsRoutes from './posts.routes.js';
import accountsRoutes from './accounts.routes.js';
import templatesRoutes from './templates.routes.js';
import analyticsRoutes from './analytics.routes.js';
import aiRoutes from './ai.routes.js';
import paymentRoutes from './payment.routes.js';
import queueRoutes from './queue.routes.js';
import quotaRoutes from './quota.routes.js';
import earlyAccessRoutes from './early-access.routes.js';
import autopostRoutes from './autopost.routes.js';
import linkedInSyncRoutes from './linkedin-sync.routes.js';
import utmRoutes from './utm.routes.js';

const router = Router();

// Mount routes
router.use('/auth', authRoutes);
router.use('/posts', postsRoutes);
router.use('/accounts', accountsRoutes);
router.use('/templates', templatesRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/ai', aiRoutes);
router.use('/payments', paymentRoutes);
router.use('/queue', queueRoutes);
router.use('/quota', quotaRoutes);
router.use('/early-access', earlyAccessRoutes);
router.use('/autopost', autopostRoutes);
router.use('/linkedin', linkedInSyncRoutes);
router.use('/utm', utmRoutes);

export { router as routes };
