const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const bcrypt = require('bcrypt');
const request = require('supertest');
const { prisma } = require('../src/config');
const createApp = require('../src/app');
const { sign } = require('../src/config/tokens');

const validPassword = 'Better-Password-42';
let dir;
let api;
let owner;
let other;
let mod;
let admin;
let post;

function bearer(user) {
  return 'Bearer ' + sign(user.id, process.env.JWT_ACCESS_SECRET, 'access', 900);
}

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'kt04-'));
  process.env.DATABASE_URL = pathToFileURL(path.join(dir, 'test.db')).href;
  process.env.JWT_ACCESS_SECRET = 'test-access-key-xxxxxxxxxxxxxxxxxxxxxxxxx';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-key-xxxxxxxxxxxxxxxxxxxxxxxx';
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
    env: process.env,
  });
  await prisma.$connect();
  const passwordHash = await bcrypt.hash(validPassword, 4);
  [owner, other, mod, admin] = await Promise.all(
    ['USER', 'USER', 'MODERATOR', 'ADMIN'].map((role, i) => prisma.user.create({
      data: { role, name: 'Fixture ' + i, email: `fixture${i}@example.com`, passwordHash },
    }))
  );
}, 30000);

beforeEach(async () => {
  api = request(createApp());
  await prisma.refreshSession.deleteMany();
  await prisma.post.deleteMany();
  post = await prisma.post.create({ data: { title: 'Test post', authorId: owner.id } });
});

afterAll(async () => {
  await prisma.$disconnect();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test('registers a USER and stores a bcrypt hash', async () => {
  const email = 'newuser@example.com';
  const res = await api.post('/auth/register').send({ email, name: 'New', password: validPassword }).expect(201);
  expect(res.body).toMatchObject({ email, role: 'USER' });
  expect(res.body).not.toHaveProperty('passwordHash');
  const user = await prisma.user.findUnique({ where: { email }, select: { passwordHash: true } });
  expect(user.passwordHash).not.toBe(validPassword);
  expect(await bcrypt.compare(validPassword, user.passwordHash)).toBe(true);
});

test('rejects duplicate email in a different case', async () => {
  await api.post('/auth/register').send({
    email: owner.email.toUpperCase(), name: 'Duplicate', password: validPassword,
  }).expect(409);
});

test('rejects role assignment during public registration', async () => {
  await api.post('/auth/register').send({
    email: 'role@example.com', name: 'Demo', password: validPassword, role: 'ADMIN',
  }).expect(400);
});

test('logs in and returns a bearer token and HttpOnly cookie', async () => {
  const res = await api.post('/auth/login').send({ email: owner.email, password: validPassword }).expect(200);
  expect(res.body).toMatchObject({ accessToken: expect.any(String), tokenType: 'Bearer' });
  expect(res.body).not.toHaveProperty('refreshToken');
  expect(res.headers['set-cookie'][0]).toMatch(/refreshToken=.*Path=\/auth;.*HttpOnly; SameSite=Strict/);
});

test('rejects a wrong password', async () => {
  await api.post('/auth/login').send({ email: owner.email, password: 'Wrong-Password-42' }).expect(401);
});

test('returns current user with a bearer token and omits hashes from post authors', async () => {
  const res = await api.get('/auth/me').set('Authorization', bearer(owner)).expect(200);
  expect(res.body).toMatchObject({ id: owner.id, email: owner.email });
  expect(res.body).not.toHaveProperty('passwordHash');
  const list = await api.get('/api/posts').set('Authorization', bearer(owner)).expect(200);
  expect(list.body.data[0].author).not.toHaveProperty('passwordHash');
});

test('rejects protected routes without a token', async () => {
  await api.get('/auth/me').expect(401);
  await api.get('/api/posts').expect(401);
});

test('takes post author from the authenticated user and rejects an author override', async () => {
  const res = await api.post('/api/posts').set('Authorization', bearer(other)).send({ title: 'Mine' }).expect(201);
  expect(res.body.authorId).toBe(other.id);
  await api.post('/api/posts').set('Authorization', bearer(other)).send({ title: 'Fake', authorId: owner.id }).expect(400);
});

test('allows an owner to edit and delete their post and denies another USER', async () => {
  await api.patch(`/api/posts/${post.id}`).set('Authorization', bearer(other)).send({ title: 'Edit' }).expect(403);
  await api.delete(`/api/posts/${post.id}`).set('Authorization', bearer(other)).expect(403);
  await api.patch(`/api/posts/${post.id}`).set('Authorization', bearer(owner)).send({ title: 'Edit' }).expect(200);
  await api.delete(`/api/posts/${post.id}`).set('Authorization', bearer(owner)).expect(204);
  expect(await prisma.post.findUnique({ where: { id: post.id } })).toBeNull();
});

test.each(['MODERATOR', 'ADMIN'])('%s can edit and delete another user’s post', async role => {
  const authorization = bearer(role === 'MODERATOR' ? mod : admin);
  await api.patch(`/api/posts/${post.id}`).set('Authorization', authorization).send({ title: 'Edit' }).expect(200);
  await api.delete(`/api/posts/${post.id}`).set('Authorization', authorization).expect(204);
});

test('restricts user listing and role changes to the specified roles', async () => {
  const route = `/admin/users/${other.id}/role`;
  const authorization = bearer(other);
  await api.get('/api/users').set('Authorization', authorization).expect(403);
  await api.get('/api/users').set('Authorization', bearer(mod)).expect(200);
  await api.get('/api/users').set('Authorization', bearer(admin)).expect(200);
  await api.patch(route).set('Authorization', authorization).send({ role: 'ADMIN' }).expect(403);
  await api.patch(route).set('Authorization', bearer(mod)).send({ role: 'ADMIN' }).expect(403);
  try {
    await api.patch(route).set('Authorization', bearer(admin)).send({ role: 'MODERATOR' }).expect(200);
    await api.get('/api/users').set('Authorization', authorization).expect(200);
  } finally {
    await prisma.user.update({ where: { id: other.id }, data: { role: 'USER' } });
  }
});

test('rotates refresh cookies, rejects replay and revokes the session on logout', async () => {
  const login = await api.post('/auth/login').send({ email: owner.email, password: validPassword }).expect(200);
  const first = login.headers['set-cookie'][0].split(';')[0];
  const refreshed = await api.post('/auth/refresh').set('Cookie', first).expect(200);
  const second = refreshed.headers['set-cookie'][0].split(';')[0];
  expect(second).not.toBe(first);
  expect(refreshed.body.accessToken).not.toBe(login.body.accessToken);
  await api.get('/auth/me').set('Authorization', 'Bearer ' + refreshed.body.accessToken).expect(200);
  await api.post('/auth/refresh').set('Cookie', first).expect(401);
  const logout = await api.post('/auth/logout').set('Cookie', second).expect(204);
  expect(logout.headers['set-cookie'][0]).toMatch(/^refreshToken=;/);
  await api.post('/auth/refresh').set('Cookie', second).expect(401);
});

test('sets Helmet headers and rejects request bodies larger than 10 KB', async () => {
  const res = await api.get('/').expect(200);
  expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  await api.post('/auth/register').send({ name: 'x'.repeat(10240) }).expect(413);
});

test('blocks the eleventh login request in the 15 minute window', async () => {
  for (let i = 0; i < 10; i += 1) await api.post('/auth/login').send({}).expect(400);
  await api.post('/auth/login').send({}).expect(429);
});

test('production error handler hides the stack', () => {
  const handle = require('../src/middleware/errorHandler');
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  handle(new Error('test detail'), { app: { get: () => 'production' } }, res, jest.fn());
  expect(res.status).toHaveBeenCalledWith(500);
  expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error' });
});
