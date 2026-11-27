const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const prisma = require('../config/prisma');
const env = require('../config/env');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { AppError } = require('../utils/errors');

const router = express.Router();

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(6).max(100),
  currency: z.string().min(3).max(5).optional(),
  timezone: z.string().min(2).max(60).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const profileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  currency: z.string().min(3).max(5).optional(),
  timezone: z.string().min(2).max(60).optional(),
  notificationPrefs: z.record(z.string(), z.boolean()).optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6).max(100),
});

function signToken(userId) {
  return jwt.sign({ userId }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

function setAuthCookie(res, token) {
  res.cookie('leadflow_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

router.post('/register', validate(registerSchema), async (req, res, next) => {
  try {
    const { name, email, password, currency, timezone } = req.validated;
    const normalizedEmail = email.toLowerCase().trim();

    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new AppError('An account with this email already exists', 409);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        currency: currency || 'INR',
        timezone: timezone || 'Asia/Kolkata',
        notificationPrefs: {
          inApp: true,
          browser: true,
          followUpReminders: true,
          meetingReminders: true,
          newMessages: true,
        },
      },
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

    // Seed starter services & tags for the new user
    await prisma.service.createMany({
      data: [
        { userId: user.id, name: 'Website Development', defaultPrice: 35000, currency: user.currency },
        { userId: user.id, name: 'E-commerce Development', defaultPrice: 65000, currency: user.currency },
        { userId: user.id, name: 'Digital Marketing', defaultPrice: 30000, currency: user.currency },
        { userId: user.id, name: 'SEO', defaultPrice: 18000, currency: user.currency },
      ],
    });
    await prisma.tag.createMany({
      data: [
        { userId: user.id, name: 'High Priority', color: '#ef4444' },
        { userId: user.id, name: 'Hot Lead', color: '#f97316' },
        { userId: user.id, name: 'Existing Customer', color: '#059669' },
      ],
    });

    const token = signToken(user.id);
    setAuthCookie(res, token);

    res.status(201).json({ success: true, data: { user, token } });
  } catch (err) {
    next(err);
  }
});

router.post('/login', validate(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.validated;
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });

    if (!user) {
      throw new AppError('Invalid email or password', 401);
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new AppError('Invalid email or password', 401);
    }

    const token = signToken(user.id);
    setAuthCookie(res, token);

    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      currency: user.currency,
      timezone: user.timezone,
      notificationPrefs: user.notificationPrefs,
      createdAt: user.createdAt,
    };

    res.json({ success: true, data: { user: safeUser, token } });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie('leadflow_token');
  res.json({ success: true, message: 'Logged out successfully' });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ success: true, data: req.user });
});

router.patch('/profile', requireAuth, validate(profileSchema), async (req, res, next) => {
  try {
    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: req.validated,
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
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/password', requireAuth, validate(passwordSchema), async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.validated;
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError('Current password is incorrect', 400);
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: req.user.id },
      data: { passwordHash },
    });
    res.json({ success: true, message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

