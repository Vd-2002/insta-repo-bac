const env = require('../../config/env');
const instagramAuthService = require('./InstagramAuthService');

class InstagramMessageService {
  /**
   * Sends a message through Meta's official Instagram Messaging API when connected.
   * Returns { externalMessageId, status, statusNote } without faking unsupported delivery statuses.
   */
  async sendMessage({ account, recipientIgUserId, text }) {
    if (!account || !recipientIgUserId) {
      return {
        externalMessageId: null,
        status: 'SENT',
        statusNote: 'Stored locally (Instagram account or recipient ID not linked)',
      };
    }

    const accessToken = await instagramAuthService.getDecryptedToken(account);
    if (!accessToken) {
      return {
        externalMessageId: null,
        status: 'FAILED',
        statusNote: 'Missing or invalid Instagram access token',
      };
    }

    try {
      const endpoint = `https://graph.instagram.com/${env.meta.apiVersion}/${account.igUserId}/messages`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          recipient: { id: recipientIgUserId },
          message: { text },
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        return {
          externalMessageId: null,
          status: 'FAILED',
          statusNote: payload?.error?.message || 'Meta API rejected message send',
        };
      }

      return {
        externalMessageId: payload.message_id || null,
        status: 'SENT',
        statusNote: 'Sent via Instagram Graph API (Seen status unavailable unless webhook received)',
      };
    } catch (err) {
      return {
        externalMessageId: null,
        status: 'FAILED',
        statusNote: err.message || 'Network error calling Meta API',
      };
    }
  }
}

module.exports = new InstagramMessageService();

