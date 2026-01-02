import { Router } from 'express';
import { authenticate } from '@/middleware/auth.middleware';
import { requireFeature } from '@/middleware/feature-access.middleware';
import * as utmController from '@/controllers/utm.controller';

const router = Router();

// All routes require authentication
router.use(authenticate);

// Generate UTM-tagged URL
router.post(
  '/generate',
  requireFeature('utmTracking'),
  utmController.generateUTM
);

// Auto-tag all links in content
router.post(
  '/auto-tag',
  requireFeature('utmTracking'),
  utmController.autoTagLinks
);

// Get link analytics
router.get(
  '/analytics',
  requireFeature('utmTracking'),
  utmController.getLinkAnalytics
);

// Get specific link details
router.get(
  '/analytics/:id',
  requireFeature('utmTracking'),
  utmController.getLinkDetails
);

// Track a click (can be called without auth for webhooks)
router.post('/track', utmController.trackClick);

// Delete a link
router.delete(
  '/:id',
  requireFeature('utmTracking'),
  utmController.deleteLink
);

export default router;
