import { Router } from 'express';
import * as paymentController from '@/controllers/payment.controller';
import { authenticate } from '@/middleware/auth.middleware';

const router = Router();

// Get available plans (public)
router.get('/plans', paymentController.getPlans);

// Razorpay webhook (no auth - verified by signature)
router.post('/webhook', paymentController.handleWebhook);

// Protected routes
router.use(authenticate);

// Create order for payment
router.post('/orders', paymentController.createOrder);

// Verify payment after completion
router.post('/verify', paymentController.verifyPayment);

// Get current subscription
router.get('/subscription', paymentController.getSubscription);

// Cancel subscription
router.post('/subscription/cancel', paymentController.cancelSubscription);

// Get payment history
router.get('/history', paymentController.getPaymentHistory);



export default router;
