const router = require('express').Router();
const Joi = require('joi');
const { prisma } = require('../config');
const { role } = require('../config/user-fields');
const { validate, id, wrap } = require('../middleware/validate');

router.patch('/:id/role', id, validate(Joi.object({
  role: role.required(),
})), wrap(async (req, res) => {
  const user = await prisma.user.update({
    where: { id: req.params.id },
    data: { role: req.body.role },
  });
  res.json(user);
}));

module.exports = router;
