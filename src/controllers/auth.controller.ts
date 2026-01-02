import { Request, Response, NextFunction } from 'express';
import { User, InviteCode, SocialAccount } from '@/models';
import { generateTokens, verifyRefreshToken } from '@/utils/jwt';
import { success, error } from '@/utils/response';
import { z } from 'zod';

// Validation schemas
const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(2, 'Name must be at least 2 characters').optional(),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const register = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = registerSchema.parse(req.body);

    // Check if user already exists
    const existingUser = await User.findOne({ email: validated.email });
    if (existingUser) {
      return error(res, 'User with this email already exists', 400);
    }

    // Create new user
    const user = new User({
      email: validated.email,
      password: validated.password,
      name: validated.name,
      tier: 'free',
    });

    await user.save();

    // Generate tokens
    const tokens = generateTokens(user._id.toString());

    // Update refresh token in database
    user.refreshToken = tokens.refreshToken;
    await user.save();

    return success(res, {
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        tier: user.tier,
      },
      ...tokens,
    }, 'Registration successful', 201);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    next(err);
  }
};

export const login = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validated = loginSchema.parse(req.body);

    // Find user by email
    const user = await User.findOne({ email: validated.email }).select('+password');
    if (!user) {
      return error(res, 'Invalid email or password', 401);
    }

    // Check password
    const isMatch = await user.comparePassword(validated.password);
    if (!isMatch) {
      return error(res, 'Invalid email or password', 401);
    }

    // Generate tokens
    const tokens = generateTokens(user._id.toString());

    // Update refresh token in database
    user.refreshToken = tokens.refreshToken;
    await user.save();

    return success(res, {
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        tier: user.tier,
        avatar: user.avatar,
      },
      ...tokens,
    }, 'Login successful');
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    next(err);
  }
};

export const refreshToken = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { refreshToken: token } = req.body;

    if (!token) {
      return error(res, 'Refresh token is required', 400);
    }

    // Verify refresh token
    const decoded = verifyRefreshToken(token);
    if (!decoded) {
      return error(res, 'Invalid refresh token', 401);
    }

    // Find user and check refresh token
    const user = await User.findById(decoded.userId).select('+refreshToken');
    if (!user || user.refreshToken !== token) {
      return error(res, 'Invalid refresh token', 401);
    }

    // Generate new tokens
    const tokens = generateTokens(user._id.toString());

    // Update refresh token in database
    user.refreshToken = tokens.refreshToken;
    await user.save();

    return success(res, tokens, 'Token refreshed successfully');
  } catch (err) {
    next(err);
  }
};

export const logout = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    // Clear refresh token
    await User.findByIdAndUpdate(user._id, { refreshToken: null });

    return success(res, null, 'Logged out successfully');
  } catch (err) {
    next(err);
  }
};

export const getMe = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const userData = await User.findById(user._id)
      .select('-refreshToken');

    if (!userData) {
      return error(res, 'User not found', 404);
    }

    // Directly query SocialAccount collection for connected accounts (more reliable)
    const socialAccounts = await SocialAccount.find({
      userId: user._id,
      isActive: true
    });

    const connectedAccounts = {
      twitter: socialAccounts.some(acc => acc.platform === 'twitter'),
      linkedin: socialAccounts.some(acc => acc.platform === 'linkedin'),
    };

    return success(res, {
      user: {
        id: userData._id,
        email: userData.email,
        name: userData.name,
        avatar: userData.avatar,
        tier: userData.tier,
        timezone: userData.timezone,
        inviteVerified: userData.inviteVerified,
        connectedAccounts,
      }
    });
  } catch (err) {
    next(err);
  }
};

export const updateProfile = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { name, avatar, timezone, preferences } = req.body;

    const updatedUser = await User.findByIdAndUpdate(
      user._id,
      {
        ...(name && { name }),
        ...(avatar && { avatar }),
        ...(timezone && { timezone }),
        ...(preferences && { preferences }),
      },
      { new: true }
    ).select('-refreshToken');

    return success(res, updatedUser, 'Profile updated successfully');
  } catch (err) {
    next(err);
  }
};

// Google OAuth initiation - handled by passport middleware
export const googleAuth = async (req: Request, res: Response, next: NextFunction) => {
  // This is handled by passport.authenticate('google') middleware
  // This function is just a placeholder that won't be reached
  next();
};

// Google OAuth callback handler
export const googleCallback = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    if (!user) {
      return error(res, 'Authentication failed', 401);
    }

    // Generate tokens
    const tokens = generateTokens(user._id.toString());

    // Update refresh token
    user.refreshToken = tokens.refreshToken;
    await user.save();

    // Redirect to frontend with tokens
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const redirectUrl = `${frontendUrl}/auth/callback?accessToken=${tokens.accessToken}&refreshToken=${tokens.refreshToken}`;

    return res.redirect(redirectUrl);
  } catch (err) {
    next(err);
  }
};

// Verify invite code
export const verifyInviteCode = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { code } = req.body;

    if (!code) {
      return error(res, 'Invite code is required', 400);
    }

    // Find the invite code
    const inviteCode = await InviteCode.findOne({
      code: code.toUpperCase().trim(),
    });

    if (!inviteCode) {
      return error(res, 'Invalid invite code', 400);
    }

    // Check if already used by someone else
    if (inviteCode.usedBy && inviteCode.usedBy !== user.email) {
      return error(res, 'This invite code has already been used', 400);
    }

    // Mark the invite code as used
    if (!inviteCode.usedBy) {
      inviteCode.usedBy = user.email;
      inviteCode.usedAt = new Date();
      await inviteCode.save();
    }

    // Update user's inviteVerified status
    await User.findByIdAndUpdate(user._id, { inviteVerified: true });

    return success(res, { verified: true }, 'Invite code verified successfully');
  } catch (err) {
    next(err);
  }
};

// Change password
export const changePassword = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return error(res, 'Current password and new password are required', 400);
    }

    if (newPassword.length < 8) {
      return error(res, 'New password must be at least 8 characters', 400);
    }

    // Get user with password
    const userData = await User.findById(user._id).select('+password');
    if (!userData) {
      return error(res, 'User not found', 404);
    }

    // If user signed up with Google and has no password
    if (!userData.password) {
      return error(res, 'Cannot change password for accounts signed up with Google. Please set a password first.', 400);
    }

    // Verify current password
    const isMatch = await userData.comparePassword(currentPassword);
    if (!isMatch) {
      return error(res, 'Current password is incorrect', 401);
    }

    // Update password
    userData.password = newPassword;
    await userData.save();

    return success(res, null, 'Password changed successfully');
  } catch (err) {
    next(err);
  }
};
