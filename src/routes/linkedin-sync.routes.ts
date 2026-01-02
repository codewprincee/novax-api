import { Router } from 'express';
import { authenticate } from '@/middleware/auth.middleware';
import { requireFeature } from '@/middleware/feature-access.middleware';
import * as linkedInSyncController from '@/controllers/linkedin-sync.controller';

const router = Router();

// All routes require authentication
router.use(authenticate);

// Trigger manual sync - requires linkedInSync feature
router.post(
  '/sync',
  requireFeature('linkedInSync'),
  linkedInSyncController.triggerSync
);

// Get sync status for all LinkedIn accounts
router.get(
  '/sync/status',
  requireFeature('linkedInSync'),
  linkedInSyncController.getSyncStatus
);

// Get synced posts (paginated)
router.get(
  '/posts',
  requireFeature('linkedInSync'),
  linkedInSyncController.getSyncedPosts
);

// Get synced posts counts by platform
router.get(
  '/posts/counts',
  requireFeature('linkedInSync'),
  linkedInSyncController.getSyncedPostsCounts
);

// Toggle post training status
router.put(
  '/posts/:id',
  requireFeature('linkedInSync'),
  linkedInSyncController.togglePostTraining
);

// Update sync settings
router.put(
  '/settings',
  requireFeature('linkedInSync'),
  linkedInSyncController.updateSyncSettings
);

export default router;
