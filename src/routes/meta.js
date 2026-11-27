const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { AppError } = require('../utils/errors');

const router = express.Router();
router.use(requireAuth);

// Notifications
router.get('/notifications', async (req, res, next) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    res.json({ success: true, data: { notifications, unreadCount } });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id', async (req, res, next) => {
  try {
    const existing = await prisma.notification.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) throw new AppError('Notification not found', 404);

    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: true, readAt: new Date() },
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/read-all', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.user.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    res.json({ success: true, message: 'All notifications marked as read' });
  } catch (err) {
    next(err);
  }
});

// Templates
const templateSchema = z.object({
  name: z.string().min(1).max(120),
  category: z.string().max(60).optional(),
  body: z.string().min(1).max(4000),
  variables: z.array(z.string()).optional(),
});

router.get('/templates', async (req, res, next) => {
  try {
    const templates = await prisma.template.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: templates });
  } catch (err) {
    next(err);
  }
});

router.post('/templates', validate(templateSchema), async (req, res, next) => {
  try {
    const d = req.validated;
    const matches = [...d.body.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);
    const variables = d.variables || [...new Set(matches)];

    const template = await prisma.template.create({
      data: {
        userId: req.user.id,
        name: d.name.trim(),
        category: d.category || 'OUTREACH',
        body: d.body,
        variables,
      },
    });
    res.status(201).json({ success: true, data: template });
  } catch (err) {
    next(err);
  }
});

router.delete('/templates/:id', async (req, res, next) => {
  try {
    await prisma.template.deleteMany({
      where: { id: req.params.id, userId: req.user.id },
    });
    res.json({ success: true, message: 'Template deleted' });
  } catch (err) {
    next(err);
  }
});

// Tags
router.get('/tags', async (req, res, next) => {
  try {
    const tags = await prisma.tag.findMany({
      where: { userId: req.user.id },
      orderBy: { name: 'asc' },
    });
    res.json({ success: true, data: tags });
  } catch (err) {
    next(err);
  }
});

router.post('/tags', async (req, res, next) => {
  try {
    const { name, color } = req.body;
    if (!name || !String(name).trim()) throw new AppError('Tag name is required', 400);
    const tag = await prisma.tag.create({
      data: { userId: req.user.id, name: String(name).trim(), color: color || '#6366f1' },
    });
    res.status(201).json({ success: true, data: tag });
  } catch (err) {
    next(err);
  }
});

router.delete('/tags/:id', async (req, res, next) => {
  try {
    await prisma.tag.deleteMany({ where: { id: req.params.id, userId: req.user.id } });
    res.json({ success: true, message: 'Tag deleted' });
  } catch (err) {
    next(err);
  }
});

// Services
const serviceSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().optional().nullable(),
  defaultPrice: z.coerce.number().min(0).optional(),
  currency: z.string().max(5).optional(),
  isActive: z.boolean().optional(),
});

router.get('/services', async (req, res, next) => {
  try {
    const services = await prisma.service.findMany({
      where: { userId: req.user.id },
      orderBy: { name: 'asc' },
    });
    res.json({ success: true, data: services });
  } catch (err) {
    next(err);
  }
});

router.post('/services', validate(serviceSchema), async (req, res, next) => {
  try {
    const d = req.validated;
    const service = await prisma.service.create({
      data: {
        userId: req.user.id,
        name: d.name.trim(),
        description: d.description || null,
        defaultPrice: d.defaultPrice || 0,
        currency: d.currency || req.user.currency || 'INR',
        isActive: d.isActive !== undefined ? d.isActive : true,
      },
    });
    res.status(201).json({ success: true, data: service });
  } catch (err) {
    next(err);
  }
});

router.patch('/services/:id', validate(serviceSchema.partial()), async (req, res, next) => {
  try {
    const existing = await prisma.service.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) throw new AppError('Service not found', 404);
    const updated = await prisma.service.update({
      where: { id: existing.id },
      data: req.validated,
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// Global Search
router.get('/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ success: true, data: { leads: [], contacts: [], opportunities: [], quotations: [], deals: [], conversations: [] } });

    const userId = req.user.id;
    const [leads, contacts, opportunities, quotations, deals, conversations] = await Promise.all([
      prisma.lead.findMany({
        where: {
          userId,
          deletedAt: null,
          OR: [
            { title: { contains: q } },
            { contact: { name: { contains: q } } },
            { contact: { instagramUsername: { contains: q } } },
            { company: { name: { contains: q } } },
          ],
        },
        include: { contact: true, company: true },
        take: 6,
      }),
      prisma.contact.findMany({
        where: {
          userId,
          deletedAt: null,
          OR: [
            { name: { contains: q } },
            { instagramUsername: { contains: q } },
            { email: { contains: q } },
            { company: { name: { contains: q } } },
          ],
        },
        include: { company: true },
        take: 6,
      }),
      prisma.opportunity.findMany({
        where: {
          userId,
          deletedAt: null,
          OR: [{ title: { contains: q } }, { serviceName: { contains: q } }],
        },
        include: { contact: true },
        take: 6,
      }),
      prisma.quotation.findMany({
        where: {
          userId,
          deletedAt: null,
          OR: [{ quotationNumber: { contains: q } }, { serviceName: { contains: q } }],
        },
        include: { contact: true },
        take: 6,
      }),
      prisma.deal.findMany({
        where: { userId, OR: [{ title: { contains: q } }, { serviceName: { contains: q } }] },
        include: { contact: true },
        take: 6,
      }),
      prisma.conversation.findMany({
        where: {
          userId,
          OR: [
            { subject: { contains: q } },
            { contact: { name: { contains: q } } },
            { contact: { instagramUsername: { contains: q } } },
          ],
        },
        include: { contact: true },
        take: 6,
      }),
    ]);

    res.json({
      success: true,
      data: { leads, contacts, opportunities, quotations, deals, conversations },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

