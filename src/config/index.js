require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient({ omit: { user: { passwordHash: true } } });
const port = Number(process.env.PORT || 3000);

module.exports = { prisma, port };
