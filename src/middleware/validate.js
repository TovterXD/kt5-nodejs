const Joi = require('joi');
const validate = (schema, source = 'body') => (req, res, next) => {
  const { error, value } = schema.validate(req[source], { abortEarly: false });
  if (error) return res.status(400).json({ error: error.details.map(d => d.message) });
  req[source] = value;
  next();
};
const id = validate(Joi.object({ id: Joi.number().integer().positive().required() }), 'params');
const pagination = { page: Joi.number().integer().min(1).default(1), limit: Joi.number().integer().min(1).max(100).default(10) };
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const result = (data, total, page, limit) => ({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } });
module.exports = { validate, id, pagination, wrap, result };
