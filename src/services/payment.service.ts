import Razorpay from 'razorpay';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { ISubscription } from '../models/Subscription';
import { IPayment } from '../models/Payment';

dotenv.config();

if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    console.warn('Razorpay keys not found in environment variables');
}

const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID || '',
    key_secret: process.env.RAZORPAY_KEY_SECRET || '',
});

export class PaymentService {
    /**
     * Create a new subscription
     */
    static async createSubscription(planId: string, totalCount = 12, customerId?: string) {
        try {
            const options: any = {
                plan_id: planId,
                total_count: totalCount,
                customer_notify: 1,
            };

            // If existing customer, link them
            // Note: Razorpay subscription create doesn't strictly require customer_id immediately 
            // if you want them to add details on checkout, but beneficial if you have it.
            // Keeping it simple for now.

            const subscription = await razorpay.subscriptions.create(options);
            return subscription;
        } catch (error) {
            console.error('Error creating subscription:', error);
            throw error;
        }
    }

    /**
     * Verify payment signature (for standard payments or subscription initial payment)
     */
    static verifySignature(orderId: string, paymentId: string, signature: string): boolean {
        const text = `${orderId}|${paymentId}`;
        const generated_signature = crypto
            .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
            .update(text)
            .digest('hex');

        return generated_signature === signature;
    }

    /**
     * Verify subscription signature
     */
    static verifySubscriptionSignature(
        subscriptionId: string,
        paymentId: string,
        signature: string
    ): boolean {
        const text = `${paymentId}|${subscriptionId}`;
        const generated_signature = crypto
            .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
            .update(text)
            .digest('hex');

        return generated_signature === signature;
    }

    /**
     * Fetch subscription details
     */
    static async getSubscription(subscriptionId: string) {
        try {
            return await razorpay.subscriptions.fetch(subscriptionId);
        } catch (error) {
            console.error('Error fetching subscription:', error);
            throw error;
        }
    }

    /**
     * Cancel subscription
     */
    static async cancelSubscription(subscriptionId: string, cancelAtCycleEnd = false) {
        try {
            return await razorpay.subscriptions.cancel(subscriptionId, cancelAtCycleEnd);
        } catch (error) {
            console.error('Error cancelling subscription:', error);
            throw error;
        }
    }
}
