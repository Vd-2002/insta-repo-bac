const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { AppError } = require('../utils/errors');
const { logActivity } = require('../utils/activity');
const instagramService = require('../services/instagram/InstagramIntegrationService');

const router = express.Router();
router.use(requireAuth);

const sendMessageSchema = z.object({
  conversationId: z.string().optional(),
  contactId: z.string().optional(),
  body: z.string().min(1).max(4000),
});

router.get('/conversations', async (req, res, next) => {
  try {
    const { search, unread, status } = req.query;
    const where = { userId: req.user.id };

    if (unread === 'true') {
      where.unreadCount = { gt: 0 };
    }
    if (status) {
      where.status = String(status);
    }
    if (search) {
      where.OR = [
        { subject: { contains: String(search) } },
        { lastMessagePreview: { contains: String(search) } },
        { contact: { name: { contains: String(search) } } },
        { contact: { instagramUsername: { contains: String(search) } } },
      ];
    }

    const conversations = await prisma.conversation.findMany({
      where,
      include: {
        contact: {
          include: {
            company: true,
            leads: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 1 },
          },
        },
        instagramAccount: { select: { id: true, username: true } },
      },
      orderBy: { lastMessageAt: 'desc' },
    });

    res.json({ success: true, data: conversations });
  } catch (err) {
    next(err);
  }
});

router.get('/conversations/:id', async (req, res, next) => {
  try {
    const conversation = await prisma.conversation.findFirst({
      where: { id: req.params.id, userId: req.user.id },
      include: {
        contact: {
          include: {
            company: true,
            leads: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 1 },
            tags: { include: { tag: true } },
          },
        },
        messages: { orderBy: { sentAt: 'asc' } },
      },
    });

    if (!conversation) throw new AppError('Conversation not found', 404);

    if (conversation.unreadCount > 0) {
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { unreadCount: 0 },
      });
    }

    res.json({ success: true, data: { ...conversation, unreadCount: 0 } });
  } catch (err) {
    next(err);
  }
});

router.post('/messages', validate(sendMessageSchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { conversationId, contactId, body } = req.validated;

    let conversation = null;
    if (conversationId) {
      conversation = await prisma.conversation.findFirst({
        where: { id: conversationId, userId },
        include: { contact: true, instagramAccount: true },
      });
    } else if (contactId) {
      const contact = await prisma.contact.findFirst({ where: { id: contactId, userId } });
      if (!contact) throw new AppError('Contact not found', 404);

      conversation = await prisma.conversation.findFirst({
        where: { userId, contactId: contact.id },
        include: { contact: true, instagramAccount: true },
      });

      if (!conversation) {
        conversation = await prisma.conversation.create({
          data: {
            userId,
            contactId: contact.id,
            subject: `Instagram DM with ${contact.name}`,
          },
          include: { contact: true, instagramAccount: true },
        });
      }
    }

    if (!conversation) throw new AppError('Conversation or Contact is required', 400);

    // Delegate to modular InstagramMessageService when connected
    const delivery = await instagramService.messages.sendMessage({
      account: conversation.instagramAccount,
      recipientIgUserId: conversation.contact.instagramUserId,
      text: body.trim(),
    });

    const message = await prisma.message.create({
      data: {
        userId,
        conversationId: conversation.id,
        externalMessageId: delivery.externalMessageId,
        direction: 'OUTBOUND',
        senderName: req.user.name,
        body: body.trim(),
        status: delivery.status,
        statusNote: delivery.statusNote,
        sentAt: new Date(),
      },
    });

    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: new Date(),
        lastMessagePreview: body.trim().slice(0, 490),
      },
    });

    await logActivity({
      userId,
      entityType: 'MESSAGE',
      entityId: conversation.id,
      contactId: conversation.contactId,
      action: 'MESSAGE_SENT',
      title: `Message sent to ${conversation.contact.name}`,
      description: body.trim().slice(0, 200),
    });

    res.status(201).json({ success: true, data: message });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

