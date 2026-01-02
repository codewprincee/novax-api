import { Request, Response, NextFunction } from 'express';
import Razorpay from 'razorpay';
import crypto from 'crypto';
import { Payment, Subscription, User } from '@/models';
import { success, error } from '@/utils/response';
import { z } from 'zod';
import { logger } from '@/utils/logger';

// Lazy initialization of Razorpay
let razorpayInstance: Razorpay | null = null;

function getRazorpay(): Razorpay {
  if (!razorpayInstance) {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      throw new Error('Razorpay credentials not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in environment.');
    }
    razorpayInstance = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }
  return razorpayInstance;
}

// Pricing plans (amounts in paise - INR smallest unit)
const PLANS = {
  starter: {
    monthly: { amount: 49900, planId: 'starter_monthly' }, // ₹499/month
    yearly: { amount: 479900, planId: 'starter_yearly' },  // ₹4,799/year (20% off)
  },
  creator: {
    monthly: { amount: 99900, planId: 'creator_monthly' }, // ₹999/month
    yearly: { amount: 959900, planId: 'creator_yearly' },  // ₹9,599/year (20% off)
  },
  pro: {
    monthly: { amount: 199900, planId: 'pro_monthly' },    // ₹1,999/month
    yearly: { amount: 1919900, planId: 'pro_yearly' },     // ₹19,199/year (20% off)
  },
  agency: {
    monthly: { amount: 499900, planId: 'agency_monthly' }, // ₹4,999/month
    yearly: { amount: 4799900, planId: 'agency_yearly' },  // ₹47,999/year (20% off)
  },
};

// Validation schemas
const createOrderSchema = z.object({
  planName: z.enum(['starter', 'creator', 'pro', 'agency']),
  billingCycle: z.enum(['monthly', 'yearly']),
});

const verifyPaymentSchema = z.object({
  razorpayOrderId: z.string(),
  razorpayPaymentId: z.string(),
  razorpaySignature: z.string(),
});

export const getPlans = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const plans = {
      starter: {
        name: 'Starter',
        tier: 'starter',
        features: [
          '30 posts/day',
          '50 AI generations/day',
          '2 social accounts',
          'Basic analytics',
          'Email support',
        ],
        pricing: {
          monthly: { amount: 499, currency: 'INR' },
          yearly: { amount: 4799, currency: 'INR', savings: '20%' },
        },
      },
      creator: {
        name: 'Creator',
        tier: 'creator',
        features: [
          '100 posts/day',
          '200 AI generations/day',
          '5 social accounts',
          'Advanced analytics',
          'Content templates',
          'Priority support',
        ],
        pricing: {
          monthly: { amount: 999, currency: 'INR' },
          yearly: { amount: 9599, currency: 'INR', savings: '20%' },
        },
      },
      pro: {
        name: 'Pro',
        tier: 'pro',
        features: [
          '500 posts/day',
          '1000 AI generations/day',
          '15 social accounts',
          'Full analytics suite',
          'Custom templates',
          'API access',
          'Dedicated support',
        ],
        pricing: {
          monthly: { amount: 1999, currency: 'INR' },
          yearly: { amount: 19199, currency: 'INR', savings: '20%' },
        },
      },
      agency: {
        name: 'Agency',
        tier: 'agency',
        features: [
          'Unlimited posts',
          'Unlimited AI generations',
          'Unlimited social accounts',
          'White-label option',
          'Team collaboration',
          'Custom integrations',
          '24/7 priority support',
        ],
        pricing: {
          monthly: { amount: 4999, currency: 'INR' },
          yearly: { amount: 47999, currency: 'INR', savings: '20%' },
        },
      },
    };

    return success(res, plans);
  } catch (err) {
    next(err);
  }
};

export const createOrder = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const validated = createOrderSchema.parse(req.body);

    const plan = PLANS[validated.planName][validated.billingCycle];
    if (!plan) {
      return error(res, 'Invalid plan', 400);
    }

    // Create Razorpay order
    const order = await getRazorpay().orders.create({
      amount: plan.amount,
      currency: 'INR',
      receipt: `order_${user._id}_${Date.now()}`,
      notes: {
        userId: user._id.toString(),
        planName: validated.planName,
        billingCycle: validated.billingCycle,
      },
    });

    // Save order to database
    const payment = new Payment({
      userId: user._id,
      razorpayOrderId: order.id,
      amount: plan.amount,
      currency: 'INR',
      status: 'created',
      planId: plan.planId,
      planName: validated.planName,
      billingCycle: validated.billingCycle,
      metadata: {
        receipt: order.receipt,
      },
    });

    await payment.save();

    return success(res, {
      orderId: order.id,
      amount: plan.amount,
      currency: 'INR',
      keyId: process.env.RAZORPAY_KEY_ID,
      planName: validated.planName,
      billingCycle: validated.billingCycle,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    next(err);
  }
};

export const verifyPayment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const validated = verifyPaymentSchema.parse(req.body);

    // Verify signature
    const body = validated.razorpayOrderId + '|' + validated.razorpayPaymentId;
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
      .update(body)
      .digest('hex');

    if (expectedSignature !== validated.razorpaySignature) {
      return error(res, 'Invalid payment signature', 400);
    }

    // Find and update payment
    const payment = await Payment.findOne({
      razorpayOrderId: validated.razorpayOrderId,
      userId: user._id,
    });

    if (!payment) {
      return error(res, 'Order not found', 404);
    }

    if (payment.status === 'captured') {
      return error(res, 'Payment already processed', 400);
    }

    // Update payment status
    payment.razorpayPaymentId = validated.razorpayPaymentId;
    payment.razorpaySignature = validated.razorpaySignature;
    payment.status = 'captured';
    payment.paidAt = new Date();
    await payment.save();

    // Calculate subscription period
    const now = new Date();
    const periodEnd = new Date(now);
    if (payment.billingCycle === 'yearly') {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    } else {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    }

    // Update or create subscription
    let subscription = await Subscription.findOne({ userId: user._id });

    if (subscription) {
      subscription.planId = payment.planId;
      subscription.planName = payment.planName;
      subscription.tier = payment.planName as any;
      subscription.billingCycle = payment.billingCycle;
      subscription.status = 'active';
      subscription.currentPeriodStart = now;
      subscription.currentPeriodEnd = periodEnd;
      subscription.cancelAtPeriodEnd = false;
      subscription.cancelledAt = undefined;
    } else {
      subscription = new Subscription({
        userId: user._id,
        planId: payment.planId,
        planName: payment.planName,
        tier: payment.planName,
        billingCycle: payment.billingCycle,
        status: 'active',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      });
    }

    await subscription.save();

    // Update user tier
    await User.findByIdAndUpdate(user._id, {
      tier: payment.planName,
      subscriptionId: subscription._id,
    });

    logger.info(`Payment successful for user ${user._id}, plan: ${payment.planName}`);

    return success(res, {
      message: 'Payment successful',
      subscription: {
        planName: subscription.planName,
        tier: subscription.tier,
        billingCycle: subscription.billingCycle,
        currentPeriodEnd: subscription.currentPeriodEnd,
      },
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    next(err);
  }
};

export const getSubscription = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const subscription = await Subscription.findOne({ userId: user._id });

    if (!subscription) {
      return success(res, {
        tier: 'free',
        status: 'active',
        message: 'No active subscription',
      });
    }

    return success(res, subscription);
  } catch (err) {
    next(err);
  }
};

export const cancelSubscription = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { cancelImmediately = false } = req.body;

    const subscription = await Subscription.findOne({ userId: user._id });

    if (!subscription) {
      return error(res, 'No active subscription found', 404);
    }

    if (subscription.status === 'cancelled') {
      return error(res, 'Subscription already cancelled', 400);
    }

    if (cancelImmediately) {
      subscription.status = 'cancelled';
      subscription.cancelledAt = new Date();

      // Downgrade user to free tier immediately
      await User.findByIdAndUpdate(user._id, { tier: 'free' });
    } else {
      // Cancel at end of billing period
      subscription.cancelAtPeriodEnd = true;
      subscription.cancelledAt = new Date();
    }

    await subscription.save();

    logger.info(`Subscription cancelled for user ${user._id}, immediate: ${cancelImmediately}`);

    return success(res, {
      message: cancelImmediately
        ? 'Subscription cancelled immediately'
        : 'Subscription will be cancelled at the end of the billing period',
      subscription,
    });
  } catch (err) {
    next(err);
  }
};

export const getPaymentHistory = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { page = '1', limit = '10' } = req.query;

    const pageNum = parseInt(page as string, 10);
    const limitNum = Math.min(parseInt(limit as string, 10), 50);
    const skip = (pageNum - 1) * limitNum;

    const [payments, total] = await Promise.all([
      Payment.find({ userId: user._id, status: 'captured' })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Payment.countDocuments({ userId: user._id, status: 'captured' }),
    ]);

    return success(res, {
      payments,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    next(err);
  }
};

// Razorpay Webhook handler
export const handleWebhook = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const signature = req.headers['x-razorpay-signature'] as string;

    // Verify webhook signature
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!)
      .update(JSON.stringify(req.body))
      .digest('hex');

    if (signature !== expectedSignature) {
      logger.warn('Invalid webhook signature received');
      return error(res, 'Invalid signature', 400);
    }

    const event = req.body;
    logger.info(`Razorpay webhook received: ${event.event}`);

    switch (event.event) {
      case 'payment.captured': {
        const paymentEntity = event.payload.payment.entity;
        await Payment.findOneAndUpdate(
          { razorpayPaymentId: paymentEntity.id },
          { status: 'captured', paidAt: new Date() }
        );
        break;
      }

      case 'payment.failed': {
        const paymentEntity = event.payload.payment.entity;
        await Payment.findOneAndUpdate(
          { razorpayOrderId: paymentEntity.order_id },
          { status: 'failed', razorpayPaymentId: paymentEntity.id }
        );
        break;
      }

      case 'refund.created': {
        const refundEntity = event.payload.refund.entity;
        await Payment.findOneAndUpdate(
          { razorpayPaymentId: refundEntity.payment_id },
          { status: 'refunded' }
        );
        break;
      }

      case 'subscription.cancelled': {
        const subscriptionEntity = event.payload.subscription.entity;
        const subscription = await Subscription.findOne({
          razorpaySubscriptionId: subscriptionEntity.id,
        });

        if (subscription) {
          subscription.status = 'cancelled';
          subscription.cancelledAt = new Date();
          await subscription.save();

          // Downgrade user
          await User.findByIdAndUpdate(subscription.userId, { tier: 'free' });
        }
        break;
      }

      default:
        logger.info(`Unhandled webhook event: ${event.event}`);
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    logger.error('Webhook processing error:', err);
    next(err);
  }
};
