const cron = require('node-cron');
const prisma = require('../config/prisma');
const { createNotification } = require('../utils/activity');

async function runReminderSweep() {
  const now = new Date();
  const in30Mins = new Date(now.getTime() + 30 * 60 * 1000);
  const fiveDaysAgo = new Date(now.getTime() - 5 * 86400 * 1000);

  try {
    // 1. Due Follow-ups
    const dueFollowUps = await prisma.followUp.findMany({
      where: {
        status: 'PENDING',
        reminderSent: false,
        dueAt: { lte: now },
      },
      include: { contact: true },
    });

    for (const fu of dueFollowUps) {
      await createNotification({
        userId: fu.userId,
        type: 'FOLLOW_UP_DUE',
        title: 'Follow-up Due',
        message: `Follow-up due for ${fu.contact.name}: ${fu.title}`,
        entityType: fu.leadId ? 'LEAD' : 'FOLLOW_UP',
        entityId: fu.leadId || fu.id,
      });
      await prisma.followUp.update({
        where: { id: fu.id },
        data: { reminderSent: true },
      });
    }

    // 2. Upcoming Meetings within 30 minutes
    const upcomingMeetings = await prisma.meeting.findMany({
      where: {
        status: 'SCHEDULED',
        reminderSent: false,
        scheduledAt: { gte: now, lte: in30Mins },
      },
      include: { contact: true },
    });

    for (const m of upcomingMeetings) {
      await createNotification({
        userId: m.userId,
        type: 'MEETING_REMINDER',
        title: 'Meeting Starting Soon',
        message: `Meeting with ${m.contact.name} (${m.title}) starts within 30 minutes.`,
        entityType: 'MEETING',
        entityId: m.id,
      });
      await prisma.meeting.update({
        where: { id: m.id },
        data: { reminderSent: true },
      });
    }

    // 3. Quotations awaiting response > 5 days
    const staleQuotes = await prisma.quotation.findMany({
      where: {
        status: 'SENT',
        responseStatus: 'NO_RESPONSE',
        sentAt: { lte: fiveDaysAgo },
        deletedAt: null,
      },
      include: { contact: true },
    });

    for (const q of staleQuotes) {
      const existing = await prisma.notification.findFirst({
        where: {
          userId: q.userId,
          type: 'QUOTATION_AWAITING',
          entityId: q.id,
        },
      });
      if (!existing) {
        await createNotification({
          userId: q.userId,
          type: 'QUOTATION_AWAITING',
          title: 'Quotation Awaiting Response',
          message: `Quotation ${q.quotationNumber} for ${q.contact.name} has been awaiting response for 5+ days.`,
          entityType: 'QUOTATION',
          entityId: q.id,
        });
      }
    }
  } catch (err) {
    console.error('Reminder sweep error:', err.message);
  }
}

function startScheduler() {
  // Run every 5 minutes
  const task = cron.schedule('*/5 * * * *', runReminderSweep);
  return task;
}

module.exports = { startScheduler, runReminderSweep };

