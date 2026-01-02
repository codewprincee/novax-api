import { Request, Response, NextFunction } from 'express';
import passport from 'passport';
import { IUser } from '../models/User.js';

// Use module augmentation instead of global declaration
declare module 'express-serve-static-core' {
  interface Request {
    user?: IUser;
  }
}

/**
 * Middleware that requires authentication
 * Returns 401 if user is not authenticated
 */
export const authenticate = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  passport.authenticate(
    'jwt',
    { session: false },
    (err: Error | null, user: IUser | false) => {
      if (err) {
        return next(err);
      }

      if (!user) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized',
          message: 'Please log in to access this resource',
        });
      }

      req.user = user;
      next();
    }
  )(req, res, next);
};

/**
 * Middleware that optionally authenticates user
 * Does not return error if user is not authenticated
 */
export const optionalAuth = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  passport.authenticate(
    'jwt',
    { session: false },
    (err: Error | null, user: IUser | false) => {
      if (user) {
        req.user = user;
      }
      next();
    }
  )(req, res, next);
};

/**
 * Middleware that requires specific user tier
 */
export const requireTier = (...tiers: string[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: 'Unauthorized',
      });
      return;
    }

    if (!tiers.includes(req.user.tier)) {
      res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: `This feature requires ${tiers.join(' or ')} tier`,
      });
      return;
    }

    next();
  };
};
