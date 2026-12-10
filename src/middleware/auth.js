const { prisma } = require('../config');
const { verify } = require('../config/tokens');
const { wrap } = require('./validate');

function authenticate(accessSecret) {
  return wrap(async (req, res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.get('authorization') || '')?.[1];
    if (!token) return res.status(401).json({ error: 'Access token required' });

    let claims;
    try {
      claims = verify(token, accessSecret, 'access');
    } catch {
      return res.status(401).json({ error: 'Invalid or expired access token' });
    }
    const user = await prisma.user.findUnique({ where: { id: Number(claims.sub) } });
    if (!user) return res.status(401).json({ error: 'User unavailable' });
    req.user = user;
    next();
  });
}

function allowRoles(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
    next();
  };
}

module.exports = { authenticate, allowRoles };
