const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { AppError } = require('../utils/errors');
const { logActivity } = require('../utils/activity');

const router = express.Router();
router.use(requireAuth);

const createLeadSchema = z.object({
  contactName: z.string().min(1).max(120),
  instagramUsername: z.string().max(100).optional().nullable(),
  instagramProfileUrl: z.string().max(255).optional().nullable(),
  companyName: z.string().max(150).optional().nullable(),
  website: z.string().max(255).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  phone: z.string().max(40).optional().nullable(),
  industry: z.string().max(100).optional().nullable(),
  source: z.enum(['INSTAGRAM', 'MANUAL', 'WEBSITE', 'REFERRAL', 'OTHER']).optional(),
  serviceId: z.string().optional().nullable(),
  estimatedValue: z.coerce.number().min(0).optional().nullable(),
  currency: z.string().max(5).optional(),
  notes: z.string().optional().nullable(),
  nextFollowUpAt: z.string().optional().nullable(),
  status: z.enum([
    'NEW_LEAD', 'FOLLOW_UP', 'PRICING_SHARED', 'QUOTATION_SENT',
    'MEETING_SCHEDULED', 'MEETING_DONE', 'DEAL_DONE', 'LOST', 'ARCHIVED',
  ]).optional(),
});

const updateLeadSchema = z.object({
  status: z.enum([
    'NEW_LEAD', 'FOLLOW_UP', 'PRICING_SHARED', 'QUOTATION_SENT',
    'MEETING_SCHEDULED', 'MEETING_DONE', 'DEAL_DONE', 'LOST', 'ARCHIVED',
  ]).optional(),
  serviceId: z.string().optional().nullable(),
  estimatedValue: z.coerce.number().min(0).optional().nullable(),
  industry: z.string().max(100).optional().nullable(),
  notes: z.string().optional().nullable(),
  nextFollowUpAt: z.string().optional().nullable(),
  title: z.string().max(200).optional().nullable(),
});

router.get('/', async (req, res, next) => {
  try {
    const { status, source, industry, tagId, search } = req.query;
    const where = { userId: req.user.id, deletedAt: null };

    if (status) where.status = String(status);
    if (source) where.source = String(source);
    if (industry) where.industry = { contains: String(industry) };
    if (tagId) {
      where.contact = { tags: { some: { tagId: String(tagId) } } };
    }
    if (search) {
      where.OR = [
        { title: { contains: String(search) } },
        { contact: { name: { contains: String(search) } } },
        { contact: { instagramUsername: { contains: String(search) } } },
        { company: { name: { contains: String(search) } } },
      ];
    }

    const leads = await prisma.lead.findMany({
      where,
      include: {
        contact: { include: { tags: { include: { tag: true } } } },
        company: true,
        service: true,
      },
      orderBy: { updatedAt: 'desc' },
    });

    res.json({ success: true, data: leads });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const lead = await prisma.lead.findFirst({
      where: { id: req.params.id, userId: req.user.id, deletedAt: null },
      include: {
        contact: {
          include: {
            tags: { include: { tag: true } },
            conversations: {
              include: { messages: { orderBy: { sentAt: 'asc' }, take: 50 } },
              orderBy: { lastMessageAt: 'desc' },
            },
          },
        },
        company: true,
        service: true,
        activities: { orderBy: { createdAt: 'desc' } },
        followUps: { orderBy: { dueAt: 'asc' } },
        pricings: { orderBy: { sharedAt: 'desc' } },
        quotations: { where: { deletedAt: null }, include: { items: true }, orderBy: { createdAt: 'desc' } },
        meetings: { orderBy: { scheduledAt: 'desc' } },
        deals: { orderBy: { closedAt: 'desc' } },
        activityLogs: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!lead) throw new AppError('Lead not found', 404);
    res.json({ success: true, data: lead });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(createLeadSchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const d = req.validated;
    const cleanIg = d.instagramUsername ? d.instagramUsername.replace(/^@/, '').trim().toLowerCase() : null;

    // Find or create Company
    let companyId = null;
    if (d.companyName && d.companyName.trim()) {
      const existingCompany = await prisma.company.findFirst({
        where: { userId, name: d.companyName.trim(), deletedAt: null },
      });
      if (existingCompany) {
        companyId = existingCompany.id;
      } else {
        const company = await prisma.company.create({
          data: {
            userId,
            name: d.companyName.trim(),
            website: d.website || null,
            industry: d.industry || null,
          },
        });
        companyId = company.id;
      }
    }

    // Reuse existing Contact if Instagram handle matches
    let contact = null;
    if (cleanIg) {
      contact = await prisma.contact.findFirst({
        where: { userId, instagramUsername: cleanIg, deletedAt: null },
      });
    }
    if (!contact) {
      contact = await prisma.contact.create({
        data: {
          userId,
          companyId,
          name: d.contactName.trim(),
          instagramUsername: cleanIg,
          instagramProfileUrl: d.instagramProfileUrl || (cleanIg ? `https://instagram.com/${cleanIg}` : null),
          email: d.email || null,
          phone: d.phone || null,
          notes: d.notes || null,
        },
      });
    }

    const service = d.serviceId ? await prisma.service.findFirst({ where: { id: d.serviceId, userId } }) : null;
    const leadTitle = `${d.companyName || d.contactName}${service ? ` - ${service.name}` : ''}`;

    const lead = await prisma.lead.create({
      data: {
        userId,
        contactId: contact.id,
        companyId: companyId || contact.companyId,
        serviceId: service?.id || null,
        title: leadTitle,
        status: d.status || 'NEW_LEAD',
        source: d.source || 'INSTAGRAM',
        industry: d.industry || null,
        estimatedValue: d.estimatedValue ?? service?.defaultPrice ?? null,
        currency: d.currency || req.user.currency || 'INR',
        notes: d.notes || null,
        lastContactedAt: new Date(),
        nextFollowUpAt: d.nextFollowUpAt ? new Date(d.nextFollowUpAt) : null,
      },
      include: { contact: true, company: true, service: true },
    });

    await prisma.leadActivity.create({
      data: {
        userId,
        leadId: lead.id,
        type: 'LEAD_CREATED',
        title: `Lead created (${lead.source})`,
        description: `Lead created for ${d.contactName}`,
      },
    });

    await logActivity({
      userId,
      entityType: 'LEAD',
      entityId: lead.id,
      contactId: contact.id,
      leadId: lead.id,
      action: 'LEAD_CREATED',
      title: `New lead created: ${leadTitle}`,
    });

    res.status(201).json({ success: true, data: lead });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', validate(updateLeadSchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const existing = await prisma.lead.findFirst({
      where: { id: req.params.id, userId, deletedAt: null },
      include: { contact: true },
    });
    if (!existing) throw new AppError('Lead not found', 404);

    const d = req.validated;
    const updated = await prisma.lead.update({
      where: { id: existing.id },
      data: {
        ...d,
        nextFollowUpAt: d.nextFollowUpAt !== undefined ? (d.nextFollowUpAt ? new Date(d.nextFollowUpAt) : null) : undefined,
      },
      include: { contact: true, company: true, service: true },
    });

    if (d.status && d.status !== existing.status) {
      await prisma.leadActivity.create({
        data: {
          userId,
          leadId: existing.id,
          type: 'STATUS_CHANGED',
          title: `Status changed from ${existing.status} to ${d.status}`,
        },
      });
      await logActivity({
        userId,
        entityType: 'LEAD',
        entityId: existing.id,
        contactId: existing.contactId,
        leadId: existing.id,
        action: 'LEAD_STATUS_CHANGED',
        title: `Lead ${existing.contact.name} moved to ${d.status.replace(/_/g, ' ')}`,
      });
    }

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/notes', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { note } = req.body;
    if (!note || !String(note).trim()) throw new AppError('Note content is required', 400);

    const lead = await prisma.lead.findFirst({ where: { id: req.params.id, userId, deletedAt: null } });
    if (!lead) throw new AppError('Lead not found', 404);

    const activity = await prisma.leadActivity.create({
      data: {
        userId,
        leadId: lead.id,
        type: 'NOTE',
        title: 'Note added',
        description: String(note).trim(),
      },
    });

    await logActivity({
      userId,
      entityType: 'LEAD',
      entityId: lead.id,
      contactId: lead.contactId,
      leadId: lead.id,
      action: 'NOTE_ADDED',
      title: 'Note added to lead',
      description: String(note).trim(),
    });

    res.status(201).json({ success: true, data: activity });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const lead = await prisma.lead.findFirst({
      where: { id: req.params.id, userId: req.user.id, deletedAt: null },
    });
    if (!lead) throw new AppError('Lead not found', 404);

    await prisma.lead.update({
      where: { id: lead.id },
      data: { deletedAt: new Date() },
    });

    res.json({ success: true, message: 'Lead deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

