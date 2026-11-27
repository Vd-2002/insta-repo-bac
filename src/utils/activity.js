const prisma = require('../config/prisma');

async function logActivity({
  userId,
  entityType,
  entityId,
  contactId = null,
  leadId = null,
  opportunityId = null,
  action,
  title,
  description = null,
  metadata = null,
}) {
  return prisma.activityLog.create({
    data: {
      userId,
      entityType,
      entityId: String(entityId),
      contactId,
      leadId,
      opportunityId,
      action,
      title,
      description,
      metadata: metadata || undefined,
    },
  });
}

async function createNotification({
  userId,
  type,
  title,
  message,
  entityType = null,
  entityId = null,
}) {
  return prisma.notification.create({
    data: {
      userId,
      type,
      title,
      message,
      entityType,
      entityId: entityId ? String(entityId) : null,
    },
  });
}

module.exports = { logActivity, createNotification };

