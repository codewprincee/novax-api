import passport from 'passport';
import { Strategy as JwtStrategy, ExtractJwt, StrategyOptions } from 'passport-jwt';
import { Strategy as GoogleStrategy, Profile } from 'passport-google-oauth20';
import { User, IUser } from '../models/User.js';
import { logger } from '../utils/logger.js';

export function configurePassport(): void {
  // JWT Strategy for API authentication
  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret) {
    logger.warn('JWT_SECRET not set - JWT authentication will not work');
    return;
  }

  const jwtOptions: StrategyOptions = {
    jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
    secretOrKey: jwtSecret,
  };

  passport.use(
    new JwtStrategy(jwtOptions, async (payload, done) => {
      try {
        const user = await User.findById(payload.sub);

        if (!user) {
          return done(null, false);
        }

        return done(null, user);
      } catch (error) {
        logger.error('JWT Strategy error:', error);
        return done(error, false);
      }
    })
  );

  // Google OAuth Strategy (optional)
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    passport.use(
      new GoogleStrategy(
        {
          clientID: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          callbackURL: process.env.GOOGLE_CALLBACK_URL || '/api/v1/auth/google/callback',
        },
        async (
          accessToken: string,
          refreshToken: string,
          profile: Profile,
          done: (error: Error | null, user?: IUser | false) => void
        ) => {
          try {
            // Check if user exists with this Google ID
            let user = await User.findOne({ googleId: profile.id });

            if (!user) {
              // Check if user exists with the same email
              const email = profile.emails?.[0]?.value;

              if (email) {
                user = await User.findOne({ email });

                if (user) {
                  // Link Google account to existing user
                  user.googleId = profile.id;
                  const avatarPhoto = profile.photos?.[0]?.value;
                  if (!user.avatar && avatarPhoto) {
                    (user as any).avatar = avatarPhoto;
                    user.avatarUrl = avatarPhoto;
                  }
                  await user.save();
                } else {
                  // Create new user
                  const avatarPhoto = profile.photos?.[0]?.value;
                  user = await User.create({
                    email,
                    name: profile.displayName,
                    avatar: avatarPhoto,
                    avatarUrl: avatarPhoto,
                    googleId: profile.id,
                  });
                }
              }
            }

            if (!user) {
              return done(new Error('Could not create user from Google profile'), false);
            }

            return done(null, user);
          } catch (error) {
            logger.error('Google OAuth error:', error);
            return done(error as Error, false);
          }
        }
      )
    );
  }
}
