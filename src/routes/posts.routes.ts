import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { postLimiter } from '../middleware/rateLimit.middleware.js';
import { checkPostLimit } from '../middleware/usage.middleware.js';
import * as postsController from '../controllers/posts.controller.js';

const router = Router();

// All routes require authentication
router.use(authenticate);

// List routes
router.get('/', postsController.getPosts);
router.get('/queue', postsController.getQueue);
router.get('/counts', postsController.getPostCounts);
router.get('/count', postsController.getPostCount);

// CRUD routes
router.get('/:id', postsController.getPost);
router.post('/', postLimiter, checkPostLimit, postsController.createPost);
router.put('/:id', postsController.updatePost);
router.delete('/:id', postsController.deletePost);

// Action routes
router.post('/:id/publish-now', postsController.publishNow);
router.post('/:id/retry', postsController.retryPost);
router.post('/queue/reorder', postsController.reorderQueue);

export default router;
