const jwt = require('jsonwebtoken');
const { randomUUID } = require('node:crypto');

const refreshLifetime = 7 * 24 * 60 * 60;
const issuer = 'kt04-blog';

function tokenConfig() {
  const accessSecret = process.env.JWT_ACCESS_SECRET;
  const refreshSecret = process.env.JWT_REFRESH_SECRET;
  if (!accessSecret || !refreshSecret || Buffer.byteLength(accessSecret) < 32 ||
      Buffer.byteLength(refreshSecret) < 32 || accessSecret === refreshSecret) {
    throw new Error('Set two different JWT secrets of at least 32 bytes in .env');
  }
  return { accessSecret, refreshSecret };
}

function sign(userId, secret, type, expiresIn, jwtid = randomUUID()) {
  return jwt.sign({ type }, secret, {
    algorithm: 'HS256', issuer, audience: type, subject: String(userId), expiresIn, jwtid,
  });
}

function verify(token, secret, type) {
  const claims = jwt.verify(token, secret, {
    algorithms: ['HS256'], issuer, audience: type,
  });
  if (claims.type !== type || typeof claims.jti !== 'string' || !/^[1-9]\d*$/.test(claims.sub)) {
    throw new jwt.JsonWebTokenError('Invalid claims');
  }
  return claims;
}

function newRefresh(userId, secret) {
  const id = randomUUID();
  const token = sign(userId, secret, 'refresh', refreshLifetime, id);
  const { exp } = jwt.decode(token);
  return { token, data: { id, userId, expiresAt: new Date(exp * 1000) } };
}

module.exports = { tokenConfig, sign, verify, newRefresh, refreshLifetime };
