const jwt = require('jsonwebtoken');
const env = require('../config/env');
const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');

async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    let token = null;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7);
    } else if (req.cookies && req.cookies.leadflow_token) {
      token = req.cookies.leadflow_token;
    }

    if (!token) {
      return next(new AppError('Authentication required', 401));
    }

    const decoded = jwt.verify(token, env.jwtSecret);
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        currency: true,
        timezone: true,
        notificationPrefs: true,
        createdAt: true,
      },
    });

    if (!user) {
      return next(new AppError('Invalid or expired session', 401));
    }

    req.user = user;
    next();
  } catch {
    return next(new AppError('Invalid or expired authentication token', 401));
  }
}

module.exports = { requireAuth };

