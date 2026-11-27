const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { AppError } = require('../utils/errors');
const { logActivity } = require('../utils/activity');

const router = express.Router();
router.use(requireAuth);

const createOpportunitySchema = z.object({
  contactId: z.string().min(1),
  serviceId: z.string().optional().nullable(),
  title: z.string().min(1).max(200),
  serviceName: z.string().min(1).max(150),
  estimatedValue: z.coerce.number().min(0).optional(),
  currency: z.string().max(5).optional(),
  stage: z.enum([
    'NEW_OPPORTUNITY', 'FOLLOW_UP', 'QUOTATION_SENT',
    'UNDER_DISCUSSION', 'ACCEPTED', 'REJECTED',
  ]).optional(),
  notes: z.string().optional().nullable(),
  expectedCloseDate: z.string().optional().nullable(),
});

const updateOpportunitySchema = z.object({
  stage: z.enum([
    'NEW_OPPORTUNITY', 'FOLLOW_UP', 'QUOTATION_SENT',
    'UNDER_DISCUSSION', 'ACCEPTED', 'REJECTED',
  ]).optional(),
  estimatedValue: z.coerce.number().min(0).optional(),
  notes: z.string().optional().nullable(),
  expectedCloseDate: z.string().optional().nullable(),
});

router.get('/', async (req, res, next) => {
  try {
    const { stage, serviceName, contactId, search } = req.query;
    const where = { userId: req.user.id, deletedAt: null };
    if (stage) where.stage = String(stage);
    if (serviceName) where.serviceName = { contains: String(serviceName) };
    if (contactId) where.contactId = String(contactId);
    if (search) {
      where.OR = [
        { title: { contains: String(search) } },
        { serviceName: { contains: String(search) } },
        { contact: { name: { contains: String(search) } } },
        { company: { name: { contains: String(search) } } },
      ];
    }

    const opportunities = await prisma.opportunity.findMany({
      where,
      include: { contact: true, company: true, service: true },
      orderBy: { updatedAt: 'desc' },
    });

    res.json({ success: true, data: opportunities });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const opp = await prisma.opportunity.findFirst({
      where: { id: req.params.id, userId: req.user.id, deletedAt: null },
      include: {
        contact: {
          include: {
            conversations: {
              include: { messages: { orderBy: { sentAt: 'asc' }, take: 30 } },
              orderBy: { lastMessageAt: 'desc' },
            },
          },
        },
        company: true,
        service: true,
        quotations: { where: { deletedAt: null }, include: { items: true }, orderBy: { createdAt: 'desc' } },
        followUps: { orderBy: { dueAt: 'asc' } },
        meetings: { orderBy: { scheduledAt: 'desc' } },
        deals: true,
        activityLogs: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!opp) throw new AppError('Opportunity not found', 404);
    res.json({ success: true, data: opp });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(createOpportunitySchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const d = req.validated;

    const contact = await prisma.contact.findFirst({
      where: { id: d.contactId, userId, deletedAt: null },
    });
    if (!contact) throw new AppError('Contact not found', 404);

    const opp = await prisma.opportunity.create({
      data: {
        userId,
        contactId: contact.id,
        companyId: contact.companyId,
        serviceId: d.serviceId || null,
        title: d.title.trim(),
        serviceName: d.serviceName.trim(),
        estimatedValue: d.estimatedValue || 0,
        currency: d.currency || req.user.currency || 'INR',
        stage: d.stage || 'NEW_OPPORTUNITY',
        notes: d.notes || null,
        expectedCloseDate: d.expectedCloseDate ? new Date(d.expectedCloseDate) : null,
      },
      include: { contact: true, company: true, service: true },
    });

    await logActivity({
      userId,
      entityType: 'OPPORTUNITY',
      entityId: opp.id,
      contactId: contact.id,
      opportunityId: opp.id,
      action: 'OPPORTUNITY_CREATED',
      title: `New opportunity created for ${contact.name}: ${opp.serviceName}`,
    });

    res.status(201).json({ success: true, data: opp });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', validate(updateOpportunitySchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const existing = await prisma.opportunity.findFirst({
      where: { id: req.params.id, userId, deletedAt: null },
      include: { contact: true },
    });
    if (!existing) throw new AppError('Opportunity not found', 404);

    const d = req.validated;
    const updated = await prisma.opportunity.update({
      where: { id: existing.id },
      data: {
        ...d,
        expectedCloseDate: d.expectedCloseDate ? new Date(d.expectedCloseDate) : undefined,
      },
      include: { contact: true, company: true, service: true },
    });

    if (d.stage && d.stage !== existing.stage) {
      await logActivity({
        userId,
        entityType: 'OPPORTUNITY',
        entityId: existing.id,
        contactId: existing.contactId,
        opportunityId: existing.id,
        action: d.stage === 'ACCEPTED' ? 'OPPORTUNITY_ACCEPTED' : 'OPPORTUNITY_STAGE_CHANGED',
        title: `Opportunity ${existing.title} moved to ${d.stage.replace(/_/g, ' ')}`,
      });
    }

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

