const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { AppError } = require('../utils/errors');

const router = express.Router();
router.use(requireAuth);

const contactSchema = z.object({
  name: z.string().min(1).max(120),
  instagramUsername: z.string().max(100).optional().nullable(),
  instagramProfileUrl: z.string().max(255).optional().nullable(),
  companyName: z.string().max(150).optional().nullable(),
  website: z.string().max(255).optional().nullable(),
  industry: z.string().max(100).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  phone: z.string().max(40).optional().nullable(),
  notes: z.string().optional().nullable(),
});

router.get('/', async (req, res, next) => {
  try {
    const { customersOnly, search, tagId } = req.query;
    const where = { userId: req.user.id, deletedAt: null };

    if (customersOnly === 'true') {
      where.isCustomer = true;
    }

    if (search) {
      where.OR = [
        { name: { contains: String(search) } },
        { instagramUsername: { contains: String(search) } },
        { email: { contains: String(search) } },
        { company: { name: { contains: String(search) } } },
      ];
    }

    if (tagId) {
      where.tags = { some: { tagId: String(tagId) } };
    }

    const contacts = await prisma.contact.findMany({
      where,
      include: {
        company: true,
        tags: { include: { tag: true } },
        deals: { where: { status: 'WON' } },
        opportunities: { where: { deletedAt: null } },
        _count: {
          select: { leads: true, opportunities: true, deals: true, conversations: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    res.json({ success: true, data: contacts });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const contact = await prisma.contact.findFirst({
      where: { id: req.params.id, userId: req.user.id, deletedAt: null },
      include: {
        company: true,
        tags: { include: { tag: true } },
        leads: { where: { deletedAt: null }, include: { service: true }, orderBy: { createdAt: 'desc' } },
        conversations: {
          include: {
            messages: { orderBy: { sentAt: 'asc' }, take: 50 },
          },
          orderBy: { lastMessageAt: 'desc' },
        },
        opportunities: {
          where: { deletedAt: null },
          include: { service: true },
          orderBy: { createdAt: 'desc' },
        },
        deals: { orderBy: { closedAt: 'desc' } },
        quotations: { where: { deletedAt: null }, include: { items: true }, orderBy: { createdAt: 'desc' } },
        meetings: { orderBy: { scheduledAt: 'desc' } },
        followUps: { orderBy: { dueAt: 'asc' } },
        pricings: { orderBy: { sharedAt: 'desc' } },
        activityLogs: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    });

    if (!contact) {
      throw new AppError('Contact not found', 404);
    }

    res.json({ success: true, data: contact });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(contactSchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const data = req.validated;
    const cleanIg = data.instagramUsername ? data.instagramUsername.replace(/^@/, '').trim().toLowerCase() : null;

    // Never duplicate an existing contact with the same Instagram username
    if (cleanIg) {
      const existing = await prisma.contact.findFirst({
        where: { userId, instagramUsername: cleanIg, deletedAt: null },
        include: { company: true },
      });
      if (existing) {
        return res.json({ success: true, data: existing, reused: true });
      }
    }

    let companyId = null;
    if (data.companyName && data.companyName.trim()) {
      const existingCompany = await prisma.company.findFirst({
        where: { userId, name: data.companyName.trim(), deletedAt: null },
      });
      if (existingCompany) {
        companyId = existingCompany.id;
      } else {
        const company = await prisma.company.create({
          data: {
            userId,
            name: data.companyName.trim(),
            website: data.website || null,
            industry: data.industry || null,
          },
        });
        companyId = company.id;
      }
    }

    const contact = await prisma.contact.create({
      data: {
        userId,
        companyId,
        name: data.name.trim(),
        instagramUsername: cleanIg,
        instagramProfileUrl: data.instagramProfileUrl || (cleanIg ? `https://instagram.com/${cleanIg}` : null),
        email: data.email || null,
        phone: data.phone || null,
        notes: data.notes || null,
      },
      include: { company: true },
    });

    res.status(201).json({ success: true, data: contact });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', validate(contactSchema.partial()), async (req, res, next) => {
  try {
    const existing = await prisma.contact.findFirst({
      where: { id: req.params.id, userId: req.user.id, deletedAt: null },
    });
    if (!existing) throw new AppError('Contact not found', 404);

    const data = req.validated;
    const cleanIg = data.instagramUsername !== undefined
      ? (data.instagramUsername ? data.instagramUsername.replace(/^@/, '').trim().toLowerCase() : null)
      : undefined;

    const updated = await prisma.contact.update({
      where: { id: existing.id },
      data: {
        name: data.name,
        instagramUsername: cleanIg,
        instagramProfileUrl: data.instagramProfileUrl,
        email: data.email || null,
        phone: data.phone,
        notes: data.notes,
      },
      include: { company: true, tags: { include: { tag: true } } },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/tags', async (req, res, next) => {
  try {
    const { tagId } = req.body;
    const contact = await prisma.contact.findFirst({ where: { id: req.params.id, userId: req.user.id } });
    const tag = await prisma.tag.findFirst({ where: { id: tagId, userId: req.user.id } });
    if (!contact || !tag) throw new AppError('Contact or Tag not found', 404);

    await prisma.contactTag.upsert({
      where: { contactId_tagId: { contactId: contact.id, tagId: tag.id } },
      update: {},
      create: { contactId: contact.id, tagId: tag.id },
    });

    res.json({ success: true, message: 'Tag added' });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/tags/:tagId', async (req, res, next) => {
  try {
    const contact = await prisma.contact.findFirst({ where: { id: req.params.id, userId: req.user.id } });
    if (!contact) throw new AppError('Contact not found', 404);

    await prisma.contactTag.deleteMany({
      where: { contactId: contact.id, tagId: req.params.tagId },
    });

    res.json({ success: true, message: 'Tag removed' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

