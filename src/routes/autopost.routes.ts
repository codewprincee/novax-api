import { Router } from 'express';
import { authenticate } from '@/middleware/auth.middleware.js';
import * as autopostController from '@/controllers/autopost.controller.js';

const router = Router();

// All routes require authentication
router.use(authenticate);

// Settings
router.get('/settings', autopostController.getSettings);
router.put('/settings', autopostController.updateSettings);

// Content generation
router.post('/generate', autopostController.generateBatch);
router.post('/regenerate/:itemId', autopostController.regenerateItem);

// Queue management
router.get('/queue', autopostController.getQueue);
router.post('/queue/schedule', autopostController.scheduleQueue);
router.delete('/queue/:itemId', autopostController.removeFromQueue);
router.patch('/queue/:itemId', autopostController.editQueueItem);
router.delete('/queue', autopostController.clearQueue);

// Stats
router.get('/stats', autopostController.getStats);

export default router;
