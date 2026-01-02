import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { aiLimiter } from '../middleware/rateLimit.middleware.js';
import { checkAILimit } from '../middleware/usage.middleware.js';
import * as aiController from '../controllers/ai.controller.js';

const router = Router();

// All routes require authentication and rate limiting
router.use(authenticate);
router.use(aiLimiter);

// AI generation routes
router.post('/generate', checkAILimit, aiController.generatePost);
router.post('/generate-thread', checkAILimit, aiController.generateThread);
router.post('/improve', checkAILimit, aiController.improveContent);
router.post('/repurpose', checkAILimit, aiController.repurposeContent);
router.post('/hashtags', checkAILimit, aiController.generateHashtags);
router.get('/usage', aiController.getUsage);

// AI settings routes
router.get('/settings', aiController.getSettings);
router.put('/settings', aiController.updateSettings);
router.post('/voice-sample', aiController.saveVoiceSample);
router.post('/analyze-voice', aiController.analyzeVoice);
router.get('/voice-analysis', aiController.getVoiceAnalysis);

// Voice profile routes (enhanced)
router.post('/voice/analyze', aiController.analyzeVoiceFromSyncedPosts);
router.get('/voice/profile', aiController.getVoiceProfile);
router.put('/voice/instructions', aiController.updateVoiceInstructions);

// Voice-aware generation routes
router.post('/generate/with-voice', checkAILimit, aiController.generateWithVoice);
router.post('/generate/hooks', checkAILimit, aiController.generateHooks);
router.post('/generate/ctas', checkAILimit, aiController.generateCTAs);
router.post('/generate/carousel', checkAILimit, aiController.generateCarouselScript);
router.post('/predict-engagement', checkAILimit, aiController.predictEngagement);

export default router;
