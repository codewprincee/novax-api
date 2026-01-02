import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import * as accountsController from '../controllers/accounts.controller.js';

const router = Router();

// OAuth callbacks don't require authentication (they handle it themselves)
router.get('/twitter/callback', accountsController.twitterCallback);
router.get('/linkedin/callback', accountsController.linkedInCallback);

// All other routes require authentication
router.use(authenticate);

// List connected accounts
router.get('/', accountsController.getAccounts);
router.get('/profiles', accountsController.getAccountProfiles);

// Twitter OAuth initiation
router.get('/connect/twitter', accountsController.connectTwitter);
router.get('/connect/twitter/init', accountsController.initTwitterConnect);

// LinkedIn OAuth initiation
router.get('/connect/linkedin', accountsController.connectLinkedIn);
router.get('/connect/linkedin/init', accountsController.initLinkedInConnect);

// Single account operations (must be after specific routes)
router.get('/:id', accountsController.getAccount);
router.delete('/:id', accountsController.disconnectAccount);
router.post('/:id/refresh', accountsController.refreshAccountToken);

export default router;
