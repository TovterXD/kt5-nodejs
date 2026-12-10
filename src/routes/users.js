const router = require('express').Router();
const Joi = require('joi');
const bcrypt = require('bcrypt');
const { prisma } = require('../config');
const { email, name, password } = require('../config/user-fields');
const { allowRoles } = require('../middleware/auth');
const { validate, id, pagination, wrap, result } = require('../middleware/validate');

const adminOnly = allowRoles('ADMIN');

router.get('/', validate(Joi.object(pagination), 'query'), wrap(async (req, res) => {
  const { page, limit } = req.query;
  const [data, total] = await prisma.$transaction([
    prisma.user.findMany({ skip: (page - 1) * limit, take: limit, orderBy: { id: 'asc' } }),
    prisma.user.count(),
  ]);
  res.json(result(data, total, page, limit));
}));

router.get('/:id', id, wrap(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { posts: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] } },
  });
  res.json(user);
}));

router.post('/', adminOnly, validate(Joi.object({
  email: email.required(), name: name.required(), password: password.required(),
})), wrap(async (req, res) => {
  const { email, name, password } = req.body;
  const passwordHash = await bcrypt.hash(password, 12);
  res.status(201).json(await prisma.user.create({ data: { email, name, passwordHash } }));
}));

router.patch('/:id', adminOnly, id, validate(Joi.object({ email, name }).min(1)), wrap(async (req, res) => {
  const user = await prisma.user.update({ where: { id: req.params.id }, data: req.body });
  res.json(user);
}));

router.delete('/:id', adminOnly, id, wrap(async (req, res) => {
  await prisma.user.delete({ where: { id: req.params.id } });
  res.status(204).end();
}));

module.exports = router;
