const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { AppError } = require('../utils/errors');
const { logActivity } = require('../utils/activity');

const router = express.Router();
router.use(requireAuth);

const createDealSchema = z.object({
  contactId: z.string().min(1),
  leadId: z.string().optional().nullable(),
  opportunityId: z.string().optional().nullable(),
  title: z.string().min(1).max(200),
  serviceName: z.string().min(1).max(150),
  dealValue: z.coerce.number().min(0),
  currency: z.string().max(5).optional(),
  status: z.enum(['WON', 'LOST']).optional(),
  paymentStatus: z.enum(['PENDING', 'PARTIAL', 'PAID']).optional(),
  notes: z.string().optional().nullable(),
});

router.get('/', async (req, res, next) => {
  try {
    const { status } = req.query;
    const where = { userId: req.user.id };
    if (status) where.status = String(status);

    const deals = await prisma.deal.findMany({
      where,
      include: { contact: true, company: true, lead: true, opportunity: true },
      orderBy: { closedAt: 'desc' },
    });

    res.json({ success: true, data: deals });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(createDealSchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const d = req.validated;

    const contact = await prisma.contact.findFirst({ where: { id: d.contactId, userId } });
    if (!contact) throw new AppError('Contact not found', 404);

    const status = d.status || 'WON';

    const deal = await prisma.deal.create({
      data: {
        userId,
        contactId: contact.id,
        companyId: contact.companyId,
        leadId: d.leadId || null,
        opportunityId: d.opportunityId || null,
        title: d.title.trim(),
        serviceName: d.serviceName.trim(),
        dealValue: d.dealValue,
        currency: d.currency || req.user.currency || 'INR',
        status,
        paymentStatus: d.paymentStatus || 'PENDING',
        notes: d.notes || null,
      },
      include: { contact: true, company: true },
    });

    // Convert contact to customer if deal is WON
    if (status === 'WON') {
      await prisma.contact.update({
        where: { id: contact.id },
        data: {
          isCustomer: true,
          customerSince: contact.customerSince || new Date(),
        },
      });
    }

    if (d.leadId) {
      await prisma.lead.updateMany({
        where: { id: d.leadId, userId },
        data: { status: status === 'WON' ? 'DEAL_DONE' : 'LOST' },
      });
    }

    if (d.opportunityId) {
      await prisma.opportunity.updateMany({
        where: { id: d.opportunityId, userId },
        data: { stage: status === 'WON' ? 'ACCEPTED' : 'REJECTED' },
      });
    }

    await logActivity({
      userId,
      entityType: 'DEAL',
      entityId: deal.id,
      contactId: contact.id,
      leadId: d.leadId || null,
      opportunityId: d.opportunityId || null,
      action: status === 'WON' ? 'DEAL_WON' : 'DEAL_LOST',
      title: `Deal ${status === 'WON' ? 'won' : 'lost'}: ${deal.title} (${deal.currency} ${deal.dealValue})`,
    });

    res.status(201).json({ success: true, data: deal });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const existing = await prisma.deal.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) throw new AppError('Deal not found', 404);

    const { paymentStatus, notes } = req.body;
    const updated = await prisma.deal.update({
      where: { id: existing.id },
      data: {
        paymentStatus: paymentStatus || undefined,
        notes: notes !== undefined ? notes : undefined,
      },
      include: { contact: true, company: true },
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

