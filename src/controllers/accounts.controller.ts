import { Request, Response, NextFunction } from 'express';
import { SocialAccount, User } from '@/models';
import { success, error } from '@/utils/response';
import { TwitterApi } from 'twitter-api-v2';
import crypto from 'crypto';

// Store OAuth states temporarily (in production, use Redis)
const oauthStates = new Map<string, { userId: string; timestamp: number }>();

// Cleanup old states every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of oauthStates.entries()) {
    if (now - value.timestamp > 600000) { // 10 minutes
      oauthStates.delete(key);
    }
  }
}, 300000);

// Twitter OAuth 2.0 configuration
const getTwitterClient = () => {
  return new TwitterApi({
    clientId: process.env.TWITTER_CLIENT_ID!,
    clientSecret: process.env.TWITTER_CLIENT_SECRET!,
  });
};

export const getAccounts = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const accounts = await SocialAccount.find({ userId: user._id })
      .select('-accessToken -refreshToken -accessTokenSecret')
      .lean();

    return success(res, accounts);
  } catch (err) {
    next(err);
  }
};

export const getAccount = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    const account = await SocialAccount.findOne({ _id: id, userId: user._id })
      .select('-accessToken -refreshToken -accessTokenSecret')
      .lean();

    if (!account) {
      return error(res, 'Account not found', 404);
    }

    return success(res, account);
  } catch (err) {
    next(err);
  }
};

export const connectTwitter = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const client = getTwitterClient();

    // Generate OAuth 2.0 authorization URL
    const { url, codeVerifier, state } = client.generateOAuth2AuthLink(
      `${process.env.API_URL}/api/v1/accounts/twitter/callback`,
      { scope: ['tweet.read', 'tweet.write', 'users.read', 'offline.access'] }
    );

    // Store state and code verifier
    oauthStates.set(state, {
      userId: user._id.toString(),
      timestamp: Date.now(),
    });

    // Store code verifier in a separate map (keyed by state)
    oauthStates.set(`verifier_${state}`, {
      userId: codeVerifier,
      timestamp: Date.now(),
    });

    // Redirect to Twitter OAuth
    return res.redirect(url);
  } catch (err) {
    next(err);
  }
};

// Init endpoint that returns OAuth URL instead of redirecting
export const initTwitterConnect = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const client = getTwitterClient();

    // Generate OAuth 2.0 authorization URL
    const { url, codeVerifier, state } = client.generateOAuth2AuthLink(
      `${process.env.API_URL}/api/v1/accounts/twitter/callback`,
      { scope: ['tweet.read', 'tweet.write', 'users.read', 'offline.access'] }
    );

    // Store state and code verifier
    oauthStates.set(state, {
      userId: user._id.toString(),
      timestamp: Date.now(),
    });

    oauthStates.set(`verifier_${state}`, {
      userId: codeVerifier,
      timestamp: Date.now(),
    });

    return success(res, { url });
  } catch (err) {
    next(err);
  }
};

export const twitterCallback = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { state, code } = req.query;

    if (!state || !code) {
      return error(res, 'Missing OAuth parameters', 400);
    }

    // Verify state
    const stateData = oauthStates.get(state as string);
    if (!stateData) {
      return error(res, 'Invalid or expired OAuth state', 400);
    }

    // Get code verifier
    const verifierData = oauthStates.get(`verifier_${state}`);
    if (!verifierData) {
      return error(res, 'Missing code verifier', 400);
    }

    const userId = stateData.userId;
    const codeVerifier = verifierData.userId;

    // Clean up states
    oauthStates.delete(state as string);
    oauthStates.delete(`verifier_${state}`);

    // Exchange code for tokens
    const client = getTwitterClient();
    const { accessToken, refreshToken, expiresIn } = await client.loginWithOAuth2({
      code: code as string,
      codeVerifier,
      redirectUri: `${process.env.API_URL}/api/v1/accounts/twitter/callback`,
    });

    // Get user info
    const userClient = new TwitterApi(accessToken);
    const { data: twitterUser } = await userClient.v2.me({
      'user.fields': ['profile_image_url', 'username', 'name'],
    });

    // Check if account already connected
    let account = await SocialAccount.findOne({
      userId,
      platform: 'twitter',
      platformUserId: twitterUser.id,
    });

    if (account) {
      // Update existing account
      account.accessToken = accessToken;
      account.refreshToken = refreshToken || account.refreshToken;
      account.tokenExpiresAt = new Date(Date.now() + (expiresIn || 7200) * 1000);
      account.isActive = true;
      await account.save();
    } else {
      // Create new account
      account = new SocialAccount({
        userId,
        platform: 'twitter',
        platformUserId: twitterUser.id,
        username: twitterUser.username,
        displayName: twitterUser.name,
        avatarUrl: twitterUser.profile_image_url,
        accessToken,
        refreshToken,
        tokenExpiresAt: new Date(Date.now() + (expiresIn || 7200) * 1000),
        isActive: true,
      });
      await account.save();
      console.log('Twitter account created:', account._id, 'for user:', userId);

      // Add to user's socialAccounts array
      await User.findByIdAndUpdate(userId, {
        $addToSet: { socialAccounts: account._id },
      });
    }

    // Redirect to frontend
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    return res.redirect(`${frontendUrl}/dashboard/settings?connected=twitter`);
  } catch (err) {
    console.error('Twitter callback error:', err);
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    return res.redirect(`${frontendUrl}/dashboard/settings?error=twitter_connection_failed`);
  }
};

export const connectLinkedIn = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    // Generate state for CSRF protection
    const state = crypto.randomBytes(32).toString('hex');
    oauthStates.set(state, {
      userId: user._id.toString(),
      timestamp: Date.now(),
    });

    // Build LinkedIn OAuth URL
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: process.env.LINKEDIN_CLIENT_ID!,
      redirect_uri: `${process.env.API_URL}/api/v1/accounts/linkedin/callback`,
      state,
      scope: 'openid profile email w_member_social',
    });

    const authUrl = `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;

    // Redirect to LinkedIn OAuth
    return res.redirect(authUrl);
  } catch (err) {
    next(err);
  }
};

// Init endpoint that returns OAuth URL instead of redirecting
export const initLinkedInConnect = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    // Generate state for CSRF protection
    const state = crypto.randomBytes(32).toString('hex');
    oauthStates.set(state, {
      userId: user._id.toString(),
      timestamp: Date.now(),
    });

    // Build LinkedIn OAuth URL
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: process.env.LINKEDIN_CLIENT_ID!,
      redirect_uri: `${process.env.API_URL}/api/v1/accounts/linkedin/callback`,
      state,
      scope: 'openid profile email w_member_social',
    });

    const url = `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;

    return success(res, { url });
  } catch (err) {
    next(err);
  }
};

export const linkedInCallback = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { state, code, error: oauthError } = req.query;

    if (oauthError) {
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
      return res.redirect(`${frontendUrl}/dashboard/settings?error=linkedin_denied`);
    }

    if (!state || !code) {
      return error(res, 'Missing OAuth parameters', 400);
    }

    // Verify state
    const stateData = oauthStates.get(state as string);
    if (!stateData) {
      return error(res, 'Invalid or expired OAuth state', 400);
    }

    const userId = stateData.userId;
    oauthStates.delete(state as string);

    // Exchange code for access token
    const tokenResponse = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: code as string,
        redirect_uri: `${process.env.API_URL}/api/v1/accounts/linkedin/callback`,
        client_id: process.env.LINKEDIN_CLIENT_ID!,
        client_secret: process.env.LINKEDIN_CLIENT_SECRET!,
      }),
    });

    const tokenData = await tokenResponse.json();

    if (!tokenData.access_token) {
      throw new Error('Failed to get access token');
    }

    // Get user profile
    const profileResponse = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
    });

    const profile = await profileResponse.json();

    // Check if account already connected
    let account = await SocialAccount.findOne({
      userId,
      platform: 'linkedin',
      platformUserId: profile.sub,
    });

    if (account) {
      // Update existing account
      account.accessToken = tokenData.access_token;
      account.refreshToken = tokenData.refresh_token || account.refreshToken;
      account.tokenExpiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
      account.isActive = true;
      await account.save();
    } else {
      // Create new account
      account = new SocialAccount({
        userId,
        platform: 'linkedin',
        platformUserId: profile.sub,
        username: profile.email,
        displayName: profile.name,
        avatarUrl: profile.picture,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        tokenExpiresAt: new Date(Date.now() + tokenData.expires_in * 1000),
        isActive: true,
      });
      await account.save();
      console.log('LinkedIn account created:', account._id, 'for user:', userId);

      // Add to user's socialAccounts array
      await User.findByIdAndUpdate(userId, {
        $addToSet: { socialAccounts: account._id },
      });
    }

    // Redirect to frontend
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    return res.redirect(`${frontendUrl}/dashboard/settings?connected=linkedin`);
  } catch (err) {
    console.error('LinkedIn callback error:', err);
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    return res.redirect(`${frontendUrl}/dashboard/settings?error=linkedin_connection_failed`);
  }
};

export const disconnectAccount = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    const account = await SocialAccount.findOne({ _id: id, userId: user._id });

    if (!account) {
      return error(res, 'Account not found', 404);
    }

    // Remove from user's socialAccounts array
    await User.findByIdAndUpdate(user._id, {
      $pull: { socialAccounts: account._id },
    });

    // Delete the account
    await account.deleteOne();

    return success(res, null, 'Account disconnected successfully');
  } catch (err) {
    next(err);
  }
};

export const refreshAccountToken = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    const account = await SocialAccount.findOne({ _id: id, userId: user._id });

    if (!account) {
      return error(res, 'Account not found', 404);
    }

    if (!account.refreshToken) {
      return error(res, 'No refresh token available. Please reconnect the account.', 400);
    }

    if (account.platform === 'twitter') {
      const client = getTwitterClient();
      const { accessToken, refreshToken, expiresIn } = await client.refreshOAuth2Token(account.refreshToken);

      account.accessToken = accessToken;
      account.refreshToken = refreshToken || account.refreshToken;
      account.tokenExpiresAt = new Date(Date.now() + (expiresIn || 7200) * 1000);
      await account.save();
    } else if (account.platform === 'linkedin') {
      const tokenResponse = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: account.refreshToken,
          client_id: process.env.LINKEDIN_CLIENT_ID!,
          client_secret: process.env.LINKEDIN_CLIENT_SECRET!,
        }),
      });

      const tokenData = await tokenResponse.json();

      if (!tokenData.access_token) {
        throw new Error('Failed to refresh token');
      }

      account.accessToken = tokenData.access_token;
      account.refreshToken = tokenData.refresh_token || account.refreshToken;
      account.tokenExpiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
      await account.save();
    }

    return success(res, { message: 'Token refreshed successfully' });
  } catch (err) {
    next(err);
  }
};

export const getAccountProfiles = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const accounts = await SocialAccount.find({ userId: user._id, isActive: true })
      .select('-accessToken -refreshToken')
      .lean();

    const hasTwitter = accounts.some(a => a.platform === 'twitter');
    const hasLinkedIn = accounts.some(a => a.platform === 'linkedin');

    const twitterAccount = accounts.find(a => a.platform === 'twitter');
    const linkedinAccount = accounts.find(a => a.platform === 'linkedin');

    return success(res, {
      hasTwitter,
      hasLinkedIn,
      twitterProfile: twitterAccount ? {
        username: twitterAccount.username,
        name: twitterAccount.displayName,
        displayName: twitterAccount.displayName,
        image: twitterAccount.avatarUrl,
        id: twitterAccount._id,
      } : null,
      linkedinProfile: linkedinAccount ? {
        username: linkedinAccount.username,
        name: linkedinAccount.displayName,
        displayName: linkedinAccount.displayName,
        image: linkedinAccount.avatarUrl,
        id: linkedinAccount._id,
      } : null,
    });
  } catch (err) {
    next(err);
  }
};
