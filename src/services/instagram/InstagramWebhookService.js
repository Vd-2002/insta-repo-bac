const crypto = require('crypto');
const env = require('../../config/env');
const prisma = require('../../config/prisma');
const { logActivity, createNotification } = require('../../utils/activity');

class InstagramWebhookService {
  verifySubscription({ mode, token, challenge }) {
    if (!env.meta.webhookVerifyToken) {
      return { valid: false, status: 503, message: 'Webhook verify token not configured' };
    }
    if (mode === 'subscribe' && token === env.meta.webhookVerifyToken) {
      return { valid: true, challenge };
    }
    return { valid: false, status: 403, message: 'Webhook verification failed' };
  }

  verifySignature(rawBody, signatureHeader) {
    if (!env.meta.appSecret) return false;
    if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;

    const expected = crypto
      .createHmac('sha256', env.meta.appSecret)
      .update(rawBody)
      .digest('hex');

    const provided = signatureHeader.slice(7);
    if (expected.length !== provided.length) return false;
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
  }

  async processWebhookPayload(payload) {
    if (!payload || payload.object !== 'instagram' || !Array.isArray(payload.entry)) {
      return { processed: 0 };
    }

    let processed = 0;

    for (const entry of payload.entry) {
      const igAccountId = String(entry.id || '');
      const account = await prisma.instagramAccount.findFirst({
        where: { igUserId: igAccountId, status: 'CONNECTED' },
      });

      if (!account) continue;

      const messagingEvents = Array.isArray(entry.messaging) ? entry.messaging : [];
      for (const event of messagingEvents) {
        const senderId = event.sender?.id ? String(event.sender.id) : null;
        const messageObj = event.message;
        if (!senderId || !messageObj || !messageObj.mid) continue;

        // Ignore echo of our own outbound messages
        if (messageObj.is_echo || senderId === account.igUserId) continue;

        const externalMessageId = String(messageObj.mid);
        const text = messageObj.text || '[Unsupported attachment]';

        // Find or create Contact without duplicating
        let contact = await prisma.contact.findFirst({
          where: { userId: account.userId, instagramUserId: senderId, deletedAt: null },
        });

        if (!contact) {
          contact = await prisma.contact.create({
            data: {
              userId: account.userId,
              name: `Instagram User ${senderId.slice(-4)}`,
              instagramUserId: senderId,
              instagramUsername: `ig_${senderId}`,
            },
          });

          await prisma.lead.create({
            data: {
              userId: account.userId,
              contactId: contact.id,
              title: `${contact.name} - Instagram Inquiry`,
              status: 'NEW_LEAD',
              source: 'INSTAGRAM',
              lastContactedAt: new Date(),
            },
          });
        }

        // Find or create Conversation
        let conversation = await prisma.conversation.findFirst({
          where: { userId: account.userId, contactId: contact.id },
        });

        if (!conversation) {
          conversation = await prisma.conversation.create({
            data: {
              userId: account.userId,
              contactId: contact.id,
              instagramAccountId: account.id,
              externalThreadId: senderId,
              subject: `Instagram DM with ${contact.name}`,
            },
          });
        }

        // Idempotency check using externalMessageId
        const existingMessage = await prisma.message.findFirst({
          where: { conversationId: conversation.id, externalMessageId },
        });
        if (existingMessage) continue;

        await prisma.message.create({
          data: {
            userId: account.userId,
            conversationId: conversation.id,
            externalMessageId,
            direction: 'INBOUND',
            senderName: contact.name,
            body: text,
            status: 'UNAVAILABLE',
            statusNote: 'Inbound Instagram message',
            sentAt: event.timestamp ? new Date(Number(event.timestamp)) : new Date(),
          },
        });

        await prisma.conversation.update({
          where: { id: conversation.id },
          data: {
            unreadCount: { increment: 1 },
            lastMessageAt: new Date(),
            lastMessagePreview: text.slice(0, 490),
          },
        });

        await logActivity({
          userId: account.userId,
          entityType: 'MESSAGE',
          entityId: conversation.id,
          contactId: contact.id,
          action: 'MESSAGE_RECEIVED',
          title: `New Instagram message from ${contact.name}`,
          description: text.slice(0, 200),
        });

        await createNotification({
          userId: account.userId,
          type: 'NEW_MESSAGE',
          title: 'New Instagram Message',
          message: `New Instagram message received from ${contact.name}.`,
          entityType: 'CONVERSATION',
          entityId: conversation.id,
        });

        processed += 1;
      }
    }

    return { processed };
  }
}

module.exports = new InstagramWebhookService();

