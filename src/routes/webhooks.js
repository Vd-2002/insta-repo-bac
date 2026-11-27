const express = require('express');
const instagramService = require('../services/instagram/InstagramIntegrationService');

const router = express.Router();

// Meta Webhook Verification (GET /api/webhooks/instagram)
router.get('/instagram', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const result = instagramService.webhooks.verifySubscription({ mode, token, challenge });
  if (result.valid) {
    return res.status(200).send(result.challenge);
  }
  return res.status(result.status || 403).json({ success: false, message: result.message });
});

// Meta Webhook Event Ingestion (POST /api/webhooks/instagram)
router.post('/instagram', async (req, res, next) => {
  try {
    const signature = req.headers['x-hub-signature-256'];
    const rawBody = req.rawBody;

    if (!rawBody || !instagramService.webhooks.verifySignature(rawBody, signature)) {
      return res.status(401).json({ success: false, message: 'Invalid webhook signature' });
    }

    const result = await instagramService.webhooks.processWebhookPayload(req.body);
    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

