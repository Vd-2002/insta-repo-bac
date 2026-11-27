const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { AppError } = require('../utils/errors');
const { logActivity, createNotification } = require('../utils/activity');

const router = express.Router();
router.use(requireAuth);

const createFollowUpSchema = z.object({
  contactId: z.string().min(1),
  leadId: z.string().optional().nullable(),
  opportunityId: z.string().optional().nullable(),
  title: z.string().min(1).max(200),
  notes: z.string().optional().nullable(),
  dueAt: z.string().min(1),
});

const updateFollowUpSchema = z.object({
  status: z.enum(['PENDING', 'COMPLETED', 'CANCELLED', 'RESCHEDULED']).optional(),
  dueAt: z.string().optional(),
  title: z.string().min(1).max(200).optional(),
  notes: z.string().optional().nullable(),
});

router.get('/', async (req, res, next) => {
  try {
    const { status, due } = req.query;
    const where = { userId: req.user.id };
    if (status) where.status = String(status);

    if (due === 'today') {
      const now = new Date();
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      where.dueAt = { lte: endOfToday };
      where.status = 'PENDING';
    }

    const followUps = await prisma.followUp.findMany({
      where,
      include: {
        contact: { include: { company: true } },
        lead: true,
        opportunity: true,
      },
      orderBy: { dueAt: 'asc' },
    });

    res.json({ success: true, data: followUps });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(createFollowUpSchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const d = req.validated;

    const contact = await prisma.contact.findFirst({ where: { id: d.contactId, userId } });
    if (!contact) throw new AppError('Contact not found', 404);

    const dueDate = new Date(d.dueAt);
    if (Number.isNaN(dueDate.getTime())) throw new AppError('Invalid dueAt date', 400);

    const followUp = await prisma.followUp.create({
      data: {
        userId,
        contactId: contact.id,
        leadId: d.leadId || null,
        opportunityId: d.opportunityId || null,
        title: d.title.trim(),
        notes: d.notes || null,
        dueAt: dueDate,
      },
      include: { contact: true, lead: true, opportunity: true },
    });

    if (d.leadId) {
      await prisma.lead.updateMany({
        where: { id: d.leadId, userId },
        data: { nextFollowUpAt: dueDate },
      });
      await prisma.leadActivity.create({
        data: {
          userId,
          leadId: d.leadId,
          type: 'FOLLOW_UP_SCHEDULED',
          title: `Follow-up scheduled: ${d.title}`,
          description: `Due at ${dueDate.toISOString()}`,
        },
      });
    }

    await logActivity({
      userId,
      entityType: 'FOLLOW_UP',
      entityId: followUp.id,
      contactId: contact.id,
      leadId: d.leadId || null,
      opportunityId: d.opportunityId || null,
      action: 'FOLLOW_UP_SCHEDULED',
      title: `Follow-up scheduled for ${contact.name}: ${d.title}`,
    });

    await createNotification({
      userId,
      type: 'FOLLOW_UP_SCHEDULED',
      title: 'Follow-up Scheduled',
      message: `Follow-up "${d.title}" scheduled for ${contact.name}.`,
      entityType: d.leadId ? 'LEAD' : 'CONTACT',
      entityId: d.leadId || contact.id,
    });

    res.status(201).json({ success: true, data: followUp });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', validate(updateFollowUpSchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const existing = await prisma.followUp.findFirst({
      where: { id: req.params.id, userId },
      include: { contact: true },
    });
    if (!existing) throw new AppError('Follow-up not found', 404);

    const d = req.validated;
    const data = { ...d };

    if (d.dueAt) {
      data.dueAt = new Date(d.dueAt);
      if (d.status === 'RESCHEDULED') {
        data.status = 'PENDING';
      }
    }
    if (d.status === 'COMPLETED') {
      data.completedAt = new Date();
    }

    const updated = await prisma.followUp.update({
      where: { id: existing.id },
      data,
      include: { contact: true, lead: true, opportunity: true },
    });

    if (d.status === 'COMPLETED') {
      await logActivity({
        userId,
        entityType: 'FOLLOW_UP',
        entityId: existing.id,
        contactId: existing.contactId,
        leadId: existing.leadId,
        opportunityId: existing.opportunityId,
        action: 'FOLLOW_UP_COMPLETED',
        title: `Follow-up completed for ${existing.contact.name}: ${existing.title}`,
      });
    }

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

