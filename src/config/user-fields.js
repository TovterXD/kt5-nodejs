const Joi = require('joi');
const { Role } = require('@prisma/client');

const email = Joi.string().trim().lowercase().max(254).email();
const name = Joi.string().trim().min(1).max(100);
const password = Joi.string().strict().min(8).max(72, 'utf8');
const role = Joi.string().valid(...Object.values(Role));

module.exports = { email, name, password, role };
