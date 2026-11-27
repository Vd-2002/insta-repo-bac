const prisma = require('../../config/prisma');
const instagramAuthService = require('./InstagramAuthService');
const instagramMessageService = require('./InstagramMessageService');
const instagramWebhookService = require('./InstagramWebhookService');

class InstagramIntegrationService {
  constructor() {
    this.auth = instagramAuthService;
    this.messages = instagramMessageService;
    this.webhooks = instagramWebhookService;
  }

  async getStatusForUser(userId) {
    const config = this.auth.getConfigStatus();
    const accounts = await prisma.instagramAccount.findMany({
      where: { userId, status: 'CONNECTED' },
      select: {
        id: true,
        igUserId: true,
        username: true,
        name: true,
        profilePictureUrl: true,
        accountType: true,
        status: true,
        connectedAt: true,
        lastSyncAt: true,
      },
    });

    return {
      ...config,
      connected: accounts.length > 0,
      accounts,
    };
  }

  async disconnectAccount(userId, accountId) {
    return prisma.instagramAccount.updateMany({
      where: { id: accountId, userId },
      data: { status: 'DISCONNECTED' },
    });
  }
}

module.exports = new InstagramIntegrationService();

