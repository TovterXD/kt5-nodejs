const { Router, json } = require('express');
const Joi = require('joi');
const bcrypt = require('bcrypt');
const { rateLimit } = require('express-rate-limit');
const { prisma } = require('../config');
const { sign, verify, newRefresh, refreshLifetime } = require('../config/tokens');
const { email, name, password } = require('../config/user-fields');
const { validate, wrap } = require('../middleware/validate');

const cookieName = 'refreshToken';
const accessLifetime = 15 * 60;
const bcryptRounds = 12;

// Compare against a bcrypt hash even when the account has no password.
const unusedHash = '$2b$12$LQv3c1yqBWcIi0OGkC3M7uPpaqSH3CgS.Zs8qOrxwx0qm/OjXqln.';

module.exports = function authRoutes({ accessSecret, refreshSecret, requireAuth, production }) {
  const router = Router();
  const cookieOptions = { httpOnly: true, secure: production, sameSite: 'strict', path: '/auth' };
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Try again later.' },
  });

  function readRefresh(req) {
    try {
      return verify(req.cookies[cookieName], refreshSecret, 'refresh');
    } catch {
      return null;
    }
  }

  function sendTokens(res, userId, session) {
    res.cookie(cookieName, session.token, { ...cookieOptions, maxAge: refreshLifetime * 1000 });
    res.json({ accessToken: sign(userId, accessSecret, 'access', accessLifetime), tokenType: 'Bearer', expiresIn: accessLifetime });
  }

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/login', loginLimiter);
  router.use(json({ limit: '10kb' }));

  router.post('/register', validate(Joi.object({
    email: email.required(), name: name.required(), password: password.required(),
  })), wrap(async (req, res) => {
    const { email, name, password } = req.body;
    const passwordHash = await bcrypt.hash(password, bcryptRounds);
    const user = await prisma.user.create({ data: { email, name, passwordHash } });
    res.status(201).json(user);
  }));

  router.post('/login', validate(Joi.object({
    email: email.required(), password: password.required(),
  })), wrap(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { email: req.body.email },
      select: { id: true, passwordHash: true },
    });
    const valid = await bcrypt.compare(req.body.password, user?.passwordHash || unusedHash);
    if (!user?.passwordHash || !valid) return res.status(401).json({ error: 'Invalid email or password' });

    const session = newRefresh(user.id, refreshSecret);
    await prisma.$transaction([
      prisma.refreshSession.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
      prisma.refreshSession.create({ data: session.data }),
    ]);
    sendTokens(res, user.id, session);
  }));

  router.post('/refresh', wrap(async (req, res) => {
    const claims = readRefresh(req);
    if (!claims) return res.status(401).json({ error: 'Invalid or expired refresh token' });
    const userId = Number(claims.sub);
    const session = newRefresh(userId, refreshSecret);
    const rotated = await prisma.$transaction(async tx => {
      const used = await tx.refreshSession.deleteMany({
        where: { id: claims.jti, userId, expiresAt: { gt: new Date() } },
      });
      if (!used.count) return false;
      await tx.refreshSession.create({ data: session.data });
      return true;
    });
    if (!rotated) return res.status(401).json({ error: 'Refresh session expired or revoked' });
    sendTokens(res, userId, session);
  }));

  router.post('/logout', wrap(async (req, res) => {
    const claims = readRefresh(req);
    if (claims) {
      await prisma.refreshSession.deleteMany({ where: { id: claims.jti, userId: Number(claims.sub) } });
    }
    res.clearCookie(cookieName, cookieOptions).status(204).end();
  }));

  router.get('/me', requireAuth, (req, res) => res.json(req.user));
  return router;
};
