import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import * as templatesController from '../controllers/templates.controller.js';

const router = Router();

// All routes require authentication
router.use(authenticate);

// List routes
router.get('/', templatesController.getTemplates);
router.get('/categories', templatesController.getCategories);

// CRUD routes
router.get('/:id', templatesController.getTemplate);
router.post('/', templatesController.createTemplate);
router.put('/:id', templatesController.updateTemplate);
router.delete('/:id', templatesController.deleteTemplate);

// Action routes
router.post('/:id/use', templatesController.useTemplate);
router.post('/:id/duplicate', templatesController.duplicateTemplate);

export default router;
