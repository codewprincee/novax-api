import { Job } from 'bullmq';
import { SocialAccount } from '@/models';
import { TwitterApi } from 'twitter-api-v2';
import { logger } from '@/utils/logger';

interface RefreshJobData {
  type: 'check-all' | 'single-account';
  accountId?: string;
}

export async function refreshTokensJob(job: Job<RefreshJobData>): Promise<{ refreshed: number }> {
  const { type, accountId } = job.data;

  let accounts: any[] = [];

  if (type === 'single-account' && accountId) {
    const account = await SocialAccount.findById(accountId);
    if (account) accounts = [account];
  } else {
    // Find accounts with tokens expiring in the next 2 hours
    const expirationThreshold = new Date(Date.now() + 2 * 60 * 60 * 1000);

    accounts = await SocialAccount.find({
      isActive: true,
      refreshToken: { $exists: true },
      tokenExpiresAt: { $lte: expirationThreshold },
    });
  }

  let refreshedCount = 0;

  for (const account of accounts) {
    try {
      if (account.platform === 'twitter') {
        await refreshTwitterToken(account);
        refreshedCount++;
      } else if (account.platform === 'linkedin') {
        await refreshLinkedInToken(account);
        refreshedCount++;
      }

      await job.updateProgress((refreshedCount / accounts.length) * 100);
    } catch (err: any) {
      logger.error(`Failed to refresh token for account ${account._id}:`, err);

      // Mark account as needing reconnection if refresh fails
      if (err.message?.includes('invalid_grant') || err.message?.includes('refresh_token')) {
        account.isActive = false;
        account.needsReconnect = true;
        await account.save();
        logger.warn(`Account ${account._id} marked for reconnection`);
      }
    }
  }

  return { refreshed: refreshedCount };
}

async function refreshTwitterToken(account: any): Promise<void> {
  if (!account.refreshToken) {
    throw new Error('No refresh token available');
  }

  const client = new TwitterApi({
    clientId: process.env.TWITTER_CLIENT_ID!,
    clientSecret: process.env.TWITTER_CLIENT_SECRET!,
  });

  const { accessToken, refreshToken, expiresIn } = await client.refreshOAuth2Token(
    account.refreshToken
  );

  account.accessToken = accessToken;
  account.refreshToken = refreshToken || account.refreshToken;
  account.tokenExpiresAt = new Date(Date.now() + (expiresIn || 7200) * 1000);
  await account.save();

  logger.info(`Refreshed Twitter token for account ${account._id}`);
}

async function refreshLinkedInToken(account: any): Promise<void> {
  if (!account.refreshToken) {
    throw new Error('No refresh token available');
  }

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
    throw new Error(`Failed to refresh LinkedIn token: ${JSON.stringify(tokenData)}`);
  }

  account.accessToken = tokenData.access_token;
  account.refreshToken = tokenData.refresh_token || account.refreshToken;
  account.tokenExpiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
  await account.save();

  logger.info(`Refreshed LinkedIn token for account ${account._id}`);
}
