const express = require('express');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/dashboard', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const [
      leads,
      followUpsDueToday,
      upcomingMeetings,
      todaysMeetings,
      pricingCount,
      quotations,
      deals,
      opportunities,
      recentActivities,
      recentLeads,
      recentOpportunities,
    ] = await Promise.all([
      prisma.lead.findMany({ where: { userId, deletedAt: null } }),
      prisma.followUp.findMany({
        where: { userId, status: 'PENDING', dueAt: { lte: endOfToday } },
        include: { contact: true, lead: true, opportunity: true },
        orderBy: { dueAt: 'asc' },
        take: 10,
      }),
      prisma.meeting.count({
        where: { userId, status: 'SCHEDULED', scheduledAt: { gte: now } },
      }),
      prisma.meeting.findMany({
        where: { userId, scheduledAt: { gte: startOfToday, lte: endOfToday } },
        include: { contact: true, company: true },
        orderBy: { scheduledAt: 'asc' },
      }),
      prisma.pricing.count({ where: { userId } }),
      prisma.quotation.findMany({ where: { userId, deletedAt: null } }),
      prisma.deal.findMany({ where: { userId } }),
      prisma.opportunity.findMany({ where: { userId, deletedAt: null } }),
      prisma.activityLog.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 12,
      }),
      prisma.lead.findMany({
        where: { userId, deletedAt: null },
        include: { contact: true, company: true, service: true },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.opportunity.findMany({
        where: { userId, deletedAt: null },
        include: { contact: true, company: true, service: true },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);

    const totalLeads = leads.length;
    const newLeads = leads.filter((l) => l.status === 'NEW_LEAD').length;
    const quotationsSent = quotations.filter((q) => ['SENT', 'VIEWED', 'RESPONDED', 'ACCEPTED', 'REJECTED'].includes(q.status)).length;
    const quotationsAwaitingResponse = quotations.filter((q) => q.status === 'SENT' && q.responseStatus === 'NO_RESPONSE').length;

    const wonDeals = deals.filter((d) => d.status === 'WON');
    const lostDeals = deals.filter((d) => d.status === 'LOST');
    const totalDealValue = wonDeals.reduce((sum, d) => sum + Number(d.dealValue || 0), 0);

    const openLeadsValue = leads
      .filter((l) => !['DEAL_DONE', 'LOST', 'ARCHIVED'].includes(l.status))
      .reduce((sum, l) => sum + Number(l.estimatedValue || 0), 0);
    const openOppsValue = opportunities
      .filter((o) => !['ACCEPTED', 'REJECTED'].includes(o.stage))
      .reduce((sum, o) => sum + Number(o.estimatedValue || 0), 0);
    const pipelineValue = openLeadsValue + openOppsValue;

    const conversionRate = totalLeads > 0 ? Number(((wonDeals.length / totalLeads) * 100).toFixed(1)) : 0;

    res.json({
      success: true,
      data: {
        metrics: {
          totalLeads,
          newLeads,
          followUpsDueToday: followUpsDueToday.length,
          upcomingMeetings,
          pricingShared: pricingCount,
          quotationsSent,
          quotationsAwaitingResponse,
          dealsWon: wonDeals.length,
          dealsLost: lostDeals.length,
          totalDealValue,
          pipelineValue,
          conversionRate,
        },
        todaysFollowUps: followUpsDueToday,
        todaysMeetings,
        recentActivities,
        recentLeads,
        recentOpportunities,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [leads, conversations, followUps, pricings, quotations, meetings, deals, opportunities] = await Promise.all([
      prisma.lead.findMany({ where: { userId, deletedAt: null } }),
      prisma.conversation.findMany({
        where: { userId },
        include: { messages: { select: { direction: true } } },
      }),
      prisma.followUp.findMany({ where: { userId } }),
      prisma.pricing.findMany({ where: { userId } }),
      prisma.quotation.findMany({ where: { userId, deletedAt: null } }),
      prisma.meeting.findMany({ where: { userId } }),
      prisma.deal.findMany({ where: { userId } }),
      prisma.opportunity.findMany({ where: { userId, deletedAt: null } }),
    ]);

    const totalOutreach = conversations.length;
    const respondedConvs = conversations.filter((c) => c.messages.some((m) => m.direction === 'INBOUND')).length;
    const responseRate = totalOutreach > 0 ? Number(((respondedConvs / totalOutreach) * 100).toFixed(1)) : 0;

    const completedFollowUps = followUps.filter((f) => f.status === 'COMPLETED').length;
    const followUpCompletionRate = followUps.length > 0 ? Number(((completedFollowUps / followUps.length) * 100).toFixed(1)) : 0;

    const sentQuotes = quotations.filter((q) => q.status !== 'DRAFT');
    const respondedQuotes = sentQuotes.filter((q) => ['RESPONDED', 'ACCEPTED', 'REJECTED'].includes(q.status));
    const quotationResponseRate = sentQuotes.length > 0 ? Number(((respondedQuotes.length / sentQuotes.length) * 100).toFixed(1)) : 0;

    const meetingsScheduled = meetings.length;
    const meetingsCompleted = meetings.filter((m) => m.status === 'COMPLETED').length;

    const wonDeals = deals.filter((d) => d.status === 'WON');
    const lostDeals = deals.filter((d) => d.status === 'LOST');
    const revenue = wonDeals.reduce((sum, d) => sum + Number(d.dealValue || 0), 0);
    const averageDealValue = wonDeals.length > 0 ? Math.round(revenue / wonDeals.length) : 0;
    const conversionRate = leads.length > 0 ? Number(((wonDeals.length / leads.length) * 100).toFixed(1)) : 0;

    const pipelineValue =
      leads.filter((l) => !['DEAL_DONE', 'LOST', 'ARCHIVED'].includes(l.status)).reduce((s, l) => s + Number(l.estimatedValue || 0), 0) +
      opportunities.filter((o) => !['ACCEPTED', 'REJECTED'].includes(o.stage)).reduce((s, o) => s + Number(o.estimatedValue || 0), 0);

    const leadStages = [
      'NEW_LEAD',
      'FOLLOW_UP',
      'PRICING_SHARED',
      'QUOTATION_SENT',
      'MEETING_SCHEDULED',
      'MEETING_DONE',
      'DEAL_DONE',
      'LOST',
    ];
    const pipelineBreakdown = leadStages.map((stage) => {
      const items = leads.filter((l) => l.status === stage);
      return {
        stage,
        count: items.length,
        value: items.reduce((s, l) => s + Number(l.estimatedValue || 0), 0),
      };
    });

    const oppStages = ['NEW_OPPORTUNITY', 'FOLLOW_UP', 'QUOTATION_SENT', 'UNDER_DISCUSSION', 'ACCEPTED', 'REJECTED'];
    const opportunityBreakdown = oppStages.map((stage) => {
      const items = opportunities.filter((o) => o.stage === stage);
      return {
        stage,
        count: items.length,
        value: items.reduce((s, o) => s + Number(o.estimatedValue || 0), 0),
      };
    });

    res.json({
      success: true,
      data: {
        totalOutreach,
        newLeads: leads.filter((l) => l.status === 'NEW_LEAD').length,
        responseRate,
        followUpCompletionRate,
        pricingShared: pricings.length,
        quotationsSent: sentQuotes.length,
        quotationResponseRate,
        meetingsScheduled,
        meetingsCompleted,
        dealsWon: wonDeals.length,
        dealsLost: lostDeals.length,
        revenue,
        averageDealValue,
        conversionRate,
        pipelineValue,
        pipelineBreakdown,
        opportunityBreakdown,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

