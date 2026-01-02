import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { Request, Response, NextFunction } from 'express';
import { User } from '../models/User.js';
import { success, error } from '../utils/response.js';

const router = Router();

// All routes require authentication
router.use(authenticate);

// Get queue settings
router.get('/settings', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const userData = await User.findById(user._id).select('queueSettings timezone').lean();

    const settings = userData?.queueSettings || {
      defaultPostTime: '09:00',
      timezone: userData?.timezone || 'UTC',
      autoSchedule: false,
      weekdayTimes: ['09:00', '12:00', '18:00'],
      weekendTimes: ['10:00', '15:00'],
    };

    return success(res, settings);
  } catch (err) {
    next(err);
  }
});

// Update queue settings
router.put('/settings', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { defaultPostTime, timezone, autoSchedule, weekdayTimes, weekendTimes } = req.body;

    await User.findByIdAndUpdate(user._id, {
      queueSettings: {
        defaultPostTime: defaultPostTime || '09:00',
        timezone: timezone || 'UTC',
        autoSchedule: autoSchedule ?? false,
        weekdayTimes: weekdayTimes || ['09:00', '12:00', '18:00'],
        weekendTimes: weekendTimes || ['10:00', '15:00'],
      },
    });

    return success(res, { message: 'Queue settings updated' });
  } catch (err) {
    next(err);
  }
});

// Get next available slot
router.get('/next-slot', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { Post } = await import('../models/Post.js');

    const userData = await User.findById(user._id).select('queueSettings timezone').lean();
    const settings = userData?.queueSettings || {
      weekdayTimes: ['09:00', '12:00', '18:00'],
      weekendTimes: ['10:00', '15:00'],
    };

    // Get all scheduled posts
    const scheduledPosts = await Post.find({
      userId: user._id,
      status: 'scheduled',
      scheduledFor: { $gte: new Date() },
    }).select('scheduledFor').lean();

    const scheduledTimes = new Set(
      scheduledPosts.map(p => p.scheduledFor?.toISOString())
    );

    // Find next available slot
    const now = new Date();
    const nextSlot = new Date(now);
    nextSlot.setMinutes(0, 0, 0);

    // Look up to 7 days ahead
    for (let day = 0; day < 7; day++) {
      const date = new Date(nextSlot);
      date.setDate(date.getDate() + day);
      const isWeekend = date.getDay() === 0 || date.getDay() === 6;
      const times = isWeekend ? settings.weekendTimes : settings.weekdayTimes;

      for (const time of times || []) {
        const [hours, minutes] = time.split(':').map(Number);
        const slotDate = new Date(date);
        slotDate.setHours(hours, minutes, 0, 0);

        if (slotDate > now && !scheduledTimes.has(slotDate.toISOString())) {
          return success(res, { nextSlot: slotDate });
        }
      }
    }

    // Default to tomorrow 9am if no slot found
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);

    return success(res, { nextSlot: tomorrow });
  } catch (err) {
    next(err);
  }
});

export default router;
