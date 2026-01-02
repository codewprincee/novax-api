import { Router, Request, Response, NextFunction } from 'express';
import { EarlyAccessSubmission } from '../models/index.js';
import { success, error } from '../utils/response.js';

const router = Router();

router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name, email, phone } = req.body;

    if (!name || !email) {
      return error(res, 'Name and email are required', 400);
    }

    // Check if email already submitted
    const existing = await EarlyAccessSubmission.findOne({ email: email.toLowerCase() });
    if (existing) {
      return error(res, 'This email has already been submitted for early access', 400);
    }

    // Create submission
    const submission = new EarlyAccessSubmission({
      name,
      email: email.toLowerCase(),
      phone,
    });

    await submission.save();

    return success(res, { message: 'Successfully joined the waitlist!' });
  } catch (err) {
    next(err);
  }
});

export default router;
