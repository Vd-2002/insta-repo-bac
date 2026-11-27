const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { AppError } = require('../utils/errors');
const { logActivity, createNotification } = require('../utils/activity');

const router = express.Router();
router.use(requireAuth);

const createMeetingSchema = z.object({
  contactId: z.string().min(1),
  companyId: z.string().optional().nullable(),
  leadId: z.string().optional().nullable(),
  opportunityId: z.string().optional().nullable(),
  title: z.string().min(1).max(200),
  scheduledAt: z.string().min(1),
  durationMinutes: z.coerce.number().int().min(5).max(480).optional(),
  meetingType: z.enum(['ONLINE', 'IN_PERSON', 'PHONE']).optional(),
  meetingLink: z.string().max(500).optional().nullable(),
  location: z.string().max(255).optional().nullable(),
  notes: z.string().optional().nullable(),
});

const updateMeetingSchema = z.object({
  status: z.enum(['SCHEDULED', 'COMPLETED', 'CANCELLED', 'RESCHEDULED']).optional(),
  outcome: z.enum([
    'INTERESTED', 'NEGOTIATION', 'NEED_CHANGES',
    'FOLLOW_UP_REQUIRED', 'NOT_INTERESTED', 'DEAL_WON', 'DEAL_LOST',
  ]).optional().nullable(),
  scheduledAt: z.string().optional(),
  notes: z.string().optional().nullable(),
});

router.get('/', async (req, res, next) => {
  try {
    const { filter } = req.query;
    const where = { userId: req.user.id };
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    if (filter === 'today') {
      where.scheduledAt = { gte: startOfToday, lte: endOfToday };
    } else if (filter === 'upcoming') {
      where.status = 'SCHEDULED';
      where.scheduledAt = { gte: now };
    } else if (filter === 'completed') {
      where.status = 'COMPLETED';
    } else if (filter === 'cancelled') {
      where.status = 'CANCELLED';
    }

    const meetings = await prisma.meeting.findMany({
      where,
      include: { contact: true, company: true, lead: true, opportunity: true },
      orderBy: { scheduledAt: 'asc' },
    });

    res.json({ success: true, data: meetings });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(createMeetingSchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const d = req.validated;

    const contact = await prisma.contact.findFirst({ where: { id: d.contactId, userId } });
    if (!contact) throw new AppError('Contact not found', 404);

    const scheduledDate = new Date(d.scheduledAt);
    if (Number.isNaN(scheduledDate.getTime())) throw new AppError('Invalid scheduledAt date', 400);

    const meeting = await prisma.meeting.create({
      data: {
        userId,
        contactId: contact.id,
        companyId: d.companyId || contact.companyId || null,
        leadId: d.leadId || null,
        opportunityId: d.opportunityId || null,
        title: d.title.trim(),
        scheduledAt: scheduledDate,
        durationMinutes: d.durationMinutes || 30,
        meetingType: d.meetingType || 'ONLINE',
        meetingLink: d.meetingLink || null,
        location: d.location || null,
        notes: d.notes || null,
      },
      include: { contact: true, company: true },
    });

    if (d.leadId) {
      await prisma.lead.updateMany({
        where: { id: d.leadId, userId },
        data: { status: 'MEETING_SCHEDULED' },
      });
    }

    await logActivity({
      userId,
      entityType: 'MEETING',
      entityId: meeting.id,
      contactId: contact.id,
      leadId: d.leadId || null,
      opportunityId: d.opportunityId || null,
      action: 'MEETING_SCHEDULED',
      title: `Meeting scheduled with ${contact.name}: ${d.title}`,
    });

    await createNotification({
      userId,
      type: 'MEETING_SCHEDULED',
      title: 'Meeting Scheduled',
      message: `Meeting "${d.title}" with ${contact.name} scheduled.`,
      entityType: 'MEETING',
      entityId: meeting.id,
    });

    res.status(201).json({ success: true, data: meeting });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', validate(updateMeetingSchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const existing = await prisma.meeting.findFirst({
      where: { id: req.params.id, userId },
      include: { contact: true },
    });
    if (!existing) throw new AppError('Meeting not found', 404);

    const d = req.validated;
    const data = { ...d };
    if (d.scheduledAt) {
      data.scheduledAt = new Date(d.scheduledAt);
      if (d.status === 'RESCHEDULED') {
        data.status = 'SCHEDULED';
      }
    }

    const updated = await prisma.meeting.update({
      where: { id: existing.id },
      data,
      include: { contact: true, company: true },
    });

    if (d.status === 'COMPLETED' && existing.leadId) {
      await prisma.lead.updateMany({
        where: { id: existing.leadId, userId },
        data: { status: 'MEETING_DONE' },
      });
    }

    if (d.status === 'COMPLETED') {
      await logActivity({
        userId,
        entityType: 'MEETING',
        entityId: existing.id,
        contactId: existing.contactId,
        leadId: existing.leadId,
        opportunityId: existing.opportunityId,
        action: 'MEETING_COMPLETED',
        title: `Meeting completed with ${existing.contact.name}${d.outcome ? ` (${d.outcome.replace(/_/g, ' ')})` : ''}`,
      });
    }

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

