const crypto = require('crypto');
const env = require('../../config/env');
const prisma = require('../../config/prisma');
const { encryptToken, decryptToken } = require('../../utils/crypto');
const { AppError } = require('../../utils/errors');

class InstagramAuthService {
  isConfigured() {
    return Boolean(env.meta.appId && env.meta.appSecret && env.meta.redirectUri);
  }

  getConfigStatus() {
    return {
      configured: this.isConfigured(),
      apiVersion: env.meta.apiVersion,
      hasAppId: Boolean(env.meta.appId),
      hasAppSecret: Boolean(env.meta.appSecret),
      hasWebhookVerifyToken: Boolean(env.meta.webhookVerifyToken),
      redirectUri: env.meta.redirectUri,
    };
  }

  getAuthorizationUrl(userId) {
    if (!this.isConfigured()) {
      throw new AppError(
        'Meta/Instagram API credentials are not configured. Add META_APP_ID, META_APP_SECRET, and META_REDIRECT_URI to backend/.env.',
        400
      );
    }

    const state = Buffer.from(
      JSON.stringify({ userId, nonce: crypto.randomBytes(8).toString('hex') })
    ).toString('base64url');

    // Official Meta Instagram Login / Messaging permissions
    const scopes = [
      'instagram_business_basic',
      'instagram_business_manage_messages',
    ].join(',');

    const params = new URLSearchParams({
      client_id: env.meta.appId,
      redirect_uri: env.meta.redirectUri,
      response_type: 'code',
      scope: scopes,
      state,
    });

    return `https://www.instagram.com/oauth/authorize?${params.toString()}`;
  }

  async handleOAuthCallback({ code, state }) {
    if (!this.isConfigured()) {
      throw new AppError('Meta/Instagram API credentials are not configured.', 400);
    }
    if (!code || !state) {
      throw new AppError('Missing OAuth code or state parameter', 400);
    }

    let parsedState;
    try {
      parsedState = JSON.parse(Buffer.from(state, 'base64url').toString('utf8'));
    } catch {
      throw new AppError('Invalid OAuth state parameter', 400);
    }

    let userId = parsedState.userId;
    if (!userId) throw new AppError('Invalid OAuth user context', 400);

    // Exchange authorization code for short-lived token
    const form = new URLSearchParams({
      client_id: env.meta.appId,
      client_secret: env.meta.appSecret,
      grant_type: 'authorization_code',
      redirect_uri: env.meta.redirectUri,
      code,
    });

    const tokenRes = await fetch('https://api.instagram.com/oauth/access_token', {
      method: 'POST',
      body: form,
    });

    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new AppError(
        tokenJson.error_message || 'Failed to exchange Instagram authorization code',
        400
      );
    }

    // Fetch basic profile via official Instagram Graph API
    const profileRes = await fetch(
      `https://graph.instagram.com/${env.meta.apiVersion}/me?fields=user_id,username,name,account_type,profile_picture_url&access_token=${encodeURIComponent(tokenJson.access_token)}`
    );
    const profile = await profileRes.json();

    const igUserId = String(profile.user_id || tokenJson.user_id || '');
    const username = profile.username || `ig_${igUserId}`;
    if (!igUserId) {
      throw new AppError('Could not retrieve Instagram account ID from Meta API', 400);
    }

    // If initiated from the public login screen, find existing user by igUserId or create one
    if (userId === 'OAUTH_LOGIN') {
      const existingIg = await prisma.instagramAccount.findFirst({
        where: { igUserId },
      });
      if (existingIg) {
        userId = existingIg.userId;
      } else {
        const newUser = await prisma.user.create({
          data: {
            name: profile.name || `@${username}`,
            email: `ig_${igUserId}@instagram.leadflow.local`,
            passwordHash: crypto.randomBytes(32).toString('hex'),
            currency: 'INR',
            timezone: 'Asia/Kolkata',
          },
        });
        userId = newUser.id;
      }
    }

    const encrypted = encryptToken(tokenJson.access_token);

    const account = await prisma.instagramAccount.upsert({
      where: { userId_igUserId: { userId, igUserId } },
      update: {
        username,
        name: profile.name || null,
        profilePictureUrl: profile.profile_picture_url || null,
        accountType: profile.account_type || 'BUSINESS',
        status: 'CONNECTED',
        lastSyncAt: new Date(),
        ...encrypted,
      },
      create: {
        userId,
        igUserId,
        username,
        name: profile.name || null,
        profilePictureUrl: profile.profile_picture_url || null,
        accountType: profile.account_type || 'BUSINESS',
        status: 'CONNECTED',
        ...encrypted,
      },
    });

    return account;
  }

  async getDecryptedToken(account) {
    return decryptToken(account.encryptedAccessToken, account.tokenIv, account.tokenAuthTag);
  }
}

module.exports = new InstagramAuthService();

