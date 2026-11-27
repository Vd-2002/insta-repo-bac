const express = require('express');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { requireAuth } = require('../middleware/auth');
const instagramService = require('../services/instagram/InstagramIntegrationService');

const router = express.Router();

router.get('/login', (req, res, next) => {
  try {
    const url = instagramService.auth.getAuthorizationUrl('OAUTH_LOGIN');
    if (req.query.mode === 'json') {
      return res.json({ success: true, data: { url } });
    }
    return res.redirect(url);
  } catch (err) {
    next(err);
  }
});

router.get('/status', requireAuth, async (req, res, next) => {
  try {
    const status = await instagramService.getStatusForUser(req.user.id);
    res.json({ success: true, data: status });
  } catch (err) {
    next(err);
  }
});

router.get('/connect', requireAuth, (req, res, next) => {
  try {
    const url = instagramService.auth.getAuthorizationUrl(req.user.id);
    if (req.query.mode === 'json') {
      return res.json({ success: true, data: { url } });
    }
    return res.redirect(url);
  } catch (err) {
    next(err);
  }
});

async function handleInstagramCallback(req, res) {
  try {
    const { code, state, error, error_description } = req.query;
    if (error) {
      return res.redirect(
        `${env.frontendUrl}/settings?ig_error=${encodeURIComponent(error_description || error)}`
      );
    }

    const account = await instagramService.auth.handleOAuthCallback({ code, state });
    const token = jwt.sign({ userId: account.userId }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
    res.cookie('leadflow_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.nodeEnv === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    return res.redirect(
      `${env.frontendUrl}/dashboard?token=${encodeURIComponent(token)}&ig_connected=${encodeURIComponent(account.username)}`
    );
  } catch (err) {
    return res.redirect(
      `${env.frontendUrl}/settings?ig_error=${encodeURIComponent(err.message || 'OAuth failed')}`
    );
  }
}

router.get('/callback', handleInstagramCallback);

router.post('/disconnect/:accountId', requireAuth, async (req, res, next) => {
  try {
    await instagramService.disconnectAccount(req.user.id, req.params.accountId);
    res.json({ success: true, message: 'Instagram account disconnected' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.handleInstagramCallback = handleInstagramCallback;

