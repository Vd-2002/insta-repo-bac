const express = require('express');
const { z } = require('zod');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { AppError } = require('../utils/errors');
const { logActivity } = require('../utils/activity');

const router = express.Router();
router.use(requireAuth);

const pricingSchema = z.object({
  contactId: z.string().min(1),
  leadId: z.string().optional().nullable(),
  opportunityId: z.string().optional().nullable(),
  conversationId: z.string().optional().nullable(),
  serviceName: z.string().min(1).max(150),
  amount: z.coerce.number().min(0),
  currency: z.string().max(5).optional(),
  notes: z.string().optional().nullable(),
});

const quotationSchema = z.object({
  contactId: z.string().min(1),
  companyId: z.string().optional().nullable(),
  leadId: z.string().optional().nullable(),
  opportunityId: z.string().optional().nullable(),
  serviceName: z.string().min(1).max(150),
  description: z.string().optional().nullable(),
  discount: z.coerce.number().min(0).optional(),
  tax: z.coerce.number().min(0).optional(),
  currency: z.string().max(5).optional(),
  validUntil: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  terms: z.string().optional().nullable(),
  status: z.enum(['DRAFT', 'SENT', 'VIEWED', 'RESPONDED', 'ACCEPTED', 'REJECTED', 'EXPIRED']).optional(),
  items: z.array(
    z.object({
      title: z.string().min(1),
      description: z.string().optional().nullable(),
      quantity: z.coerce.number().int().min(1),
      unitPrice: z.coerce.number().min(0),
    })
  ).min(1),
});

router.get('/pricings', async (req, res, next) => {
  try {
    const pricings = await prisma.pricing.findMany({
      where: { userId: req.user.id },
      include: { contact: true, lead: true, opportunity: true },
      orderBy: { sharedAt: 'desc' },
    });
    res.json({ success: true, data: pricings });
  } catch (err) {
    next(err);
  }
});

router.post('/pricings', validate(pricingSchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const d = req.validated;
    const contact = await prisma.contact.findFirst({ where: { id: d.contactId, userId } });
    if (!contact) throw new AppError('Contact not found', 404);

    const pricing = await prisma.pricing.create({
      data: {
        userId,
        contactId: contact.id,
        leadId: d.leadId || null,
        opportunityId: d.opportunityId || null,
        conversationId: d.conversationId || null,
        serviceName: d.serviceName,
        amount: d.amount,
        currency: d.currency || req.user.currency || 'INR',
        notes: d.notes || null,
      },
      include: { contact: true },
    });

    if (d.leadId) {
      await prisma.lead.updateMany({
        where: { id: d.leadId, userId, status: { in: ['NEW_LEAD', 'FOLLOW_UP'] } },
        data: { status: 'PRICING_SHARED', estimatedValue: d.amount },
      });
      await prisma.leadActivity.create({
        data: {
          userId,
          leadId: d.leadId,
          type: 'PRICING_SHARED',
          title: `Pricing shared: ${d.serviceName} (${pricing.currency} ${d.amount})`,
          description: d.notes || null,
        },
      });
    }

    await logActivity({
      userId,
      entityType: 'PRICING',
      entityId: pricing.id,
      contactId: contact.id,
      leadId: d.leadId || null,
      opportunityId: d.opportunityId || null,
      action: 'PRICING_SHARED',
      title: `Pricing shared with ${contact.name}: ${d.serviceName} (${pricing.currency} ${d.amount})`,
    });

    res.status(201).json({ success: true, data: pricing });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const { status, search } = req.query;
    const where = { userId: req.user.id, deletedAt: null };
    if (status) where.status = String(status);
    if (search) {
      where.OR = [
        { quotationNumber: { contains: String(search) } },
        { serviceName: { contains: String(search) } },
        { contact: { name: { contains: String(search) } } },
        { company: { name: { contains: String(search) } } },
      ];
    }

    const quotations = await prisma.quotation.findMany({
      where,
      include: { contact: true, company: true, items: true, lead: true, opportunity: true },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, data: quotations });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const quotation = await prisma.quotation.findFirst({
      where: { id: req.params.id, userId: req.user.id, deletedAt: null },
      include: { contact: true, company: true, items: true, lead: true, opportunity: true },
    });
    if (!quotation) throw new AppError('Quotation not found', 404);
    res.json({ success: true, data: quotation });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(quotationSchema), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const d = req.validated;

    const contact = await prisma.contact.findFirst({ where: { id: d.contactId, userId } });
    if (!contact) throw new AppError('Contact not found', 404);

    const count = await prisma.quotation.count({ where: { userId } });
    const quotationNumber = `QT-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;

    const itemsData = d.items.map((item) => ({
      title: item.title,
      description: item.description || null,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      total: item.quantity * item.unitPrice,
    }));

    const subtotal = itemsData.reduce((sum, i) => sum + i.total, 0);
    const discount = d.discount || 0;
    const tax = d.tax || 0;
    const total = Math.max(0, subtotal - discount + tax);
    const status = d.status || 'DRAFT';

    const quotation = await prisma.quotation.create({
      data: {
        userId,
        contactId: contact.id,
        companyId: d.companyId || contact.companyId || null,
        leadId: d.leadId || null,
        opportunityId: d.opportunityId || null,
        quotationNumber,
        serviceName: d.serviceName,
        description: d.description || null,
        subtotal,
        discount,
        tax,
        total,
        currency: d.currency || req.user.currency || 'INR',
        status,
        responseStatus: status === 'SENT' ? 'NO_RESPONSE' : 'NONE',
        validUntil: d.validUntil ? new Date(d.validUntil) : null,
        notes: d.notes || null,
        terms: d.terms || null,
        sentAt: status === 'SENT' ? new Date() : null,
        items: { create: itemsData },
      },
      include: { contact: true, company: true, items: true },
    });

    if (d.leadId && status === 'SENT') {
      await prisma.lead.updateMany({
        where: { id: d.leadId, userId },
        data: { status: 'QUOTATION_SENT', estimatedValue: total },
      });
    }
    if (d.opportunityId && status === 'SENT') {
      await prisma.opportunity.updateMany({
        where: { id: d.opportunityId, userId },
        data: { stage: 'QUOTATION_SENT', estimatedValue: total },
      });
    }

    await logActivity({
      userId,
      entityType: 'QUOTATION',
      entityId: quotation.id,
      contactId: contact.id,
      leadId: d.leadId || null,
      opportunityId: d.opportunityId || null,
      action: status === 'SENT' ? 'QUOTATION_SENT' : 'QUOTATION_CREATED',
      title: `Quotation ${quotationNumber} ${status === 'SENT' ? 'sent' : 'created'} for ${contact.name} (${quotation.currency} ${total})`,
    });

    res.status(201).json({ success: true, data: quotation });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const existing = await prisma.quotation.findFirst({
      where: { id: req.params.id, userId, deletedAt: null },
      include: { contact: true },
    });
    if (!existing) throw new AppError('Quotation not found', 404);

    const { status, responseStatus, notes } = req.body;
    const data = {};
    if (status) {
      data.status = status;
      if (status === 'SENT' && !existing.sentAt) {
        data.sentAt = new Date();
        data.responseStatus = 'NO_RESPONSE';
      }
      if (['RESPONDED', 'ACCEPTED', 'REJECTED'].includes(status)) {
        data.responseAt = new Date();
        data.responseStatus = 'RESPONDED';
      }
    }
    if (responseStatus) data.responseStatus = responseStatus;
    if (notes !== undefined) data.notes = notes;

    const updated = await prisma.quotation.update({
      where: { id: existing.id },
      data,
      include: { contact: true, company: true, items: true },
    });

    if (status === 'SENT' && existing.leadId) {
      await prisma.lead.updateMany({
        where: { id: existing.leadId, userId },
        data: { status: 'QUOTATION_SENT' },
      });
    }

    await logActivity({
      userId,
      entityType: 'QUOTATION',
      entityId: existing.id,
      contactId: existing.contactId,
      leadId: existing.leadId,
      opportunityId: existing.opportunityId,
      action: 'QUOTATION_UPDATED',
      title: `Quotation ${existing.quotationNumber} marked as ${updated.status}`,
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

