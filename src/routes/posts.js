const router = require('express').Router();
const Joi = require('joi');
const { prisma } = require('../config');
const { validate, id, pagination, wrap, result } = require('../middleware/validate');
const fields = {
  title: Joi.string().trim().min(1),
  content: Joi.string().allow('', null),
  published: Joi.boolean(),
  tags: Joi.array().items(Joi.string().trim().min(1)).unique(),
};
const include = { author: true, tags: true };
const tagLinks = tags => tags.map(name => ({ where: { name }, create: { name } }));
const requireOwnerOrStaff = wrap(async (req, res, next) => {
  if (req.user.role !== 'USER') return next();
  const post = await prisma.post.findUniqueOrThrow({
    where: { id: req.params.id }, select: { authorId: true },
  });
  if (post.authorId !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  next();
});
router.get('/', validate(Joi.object({ ...pagination, search: Joi.string().allow(''), published: Joi.boolean(), authorId: Joi.number().integer().positive() }), 'query'), wrap(async (req, res) => {
  const { page, limit, search, published, authorId } = req.query;
  const where = { ...(published !== undefined && { published }), ...(authorId !== undefined && { authorId }) };
  // SQLite LIKE is case insensitive only for ASCII. JS handles Cyrillic too.
  if (search) {
    const candidates = await prisma.post.findMany({ where, select: { id: true, title: true } });
    where.id = { in: candidates.filter(p => p.title.toLowerCase().includes(search.toLowerCase())).map(p => p.id) };
  }
  const [data, total] = await prisma.$transaction([prisma.post.findMany({ where, include, skip: (page-1)*limit, take: limit, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }), prisma.post.count({ where })]);
  res.json(result(data, total, page, limit));
}));
router.get('/:id', id, wrap(async (req, res) => res.json(await prisma.post.findUniqueOrThrow({ where: { id: req.params.id }, include }))));
router.post('/', validate(Joi.object({ ...fields, title: fields.title.required() })), wrap(async (req, res) => {
  const { tags, ...data } = req.body;
  const post = await prisma.post.create({ data: { ...data, author: { connect: { id: req.user.id } }, ...(tags && { tags: { connectOrCreate: tagLinks(tags) } }) }, include });
  res.status(201).json(post);
}));
router.patch('/:id', id, requireOwnerOrStaff, validate(Joi.object(fields).min(1)), wrap(async (req, res) => {
  const { tags, ...data } = req.body;
  const post = await prisma.post.update({ where: { id: req.params.id }, data: { ...data, ...(tags !== undefined && { tags: { set: [], connectOrCreate: tagLinks(tags) } }) }, include });
  res.json(post);
}));
router.delete('/:id', id, requireOwnerOrStaff, wrap(async (req, res) => { await prisma.post.delete({ where: { id: req.params.id } }); res.status(204).end(); }));
module.exports = router;
