const bcrypt = require('bcrypt');
const Joi = require('joi');
const { prisma } = require('../src/config');
const fields = require('../src/config/user-fields');

async function run() {
  const schema = Joi.object({
    id: Joi.number().integer().positive().required(),
    role: fields.role,
    password: fields.password.required(),
  });
  const { value, error } = schema.validate({
    id: process.argv[2], role: process.argv[3], password: process.env.ACCOUNT_PASSWORD,
  });
  if (error) throw new Error('Use npm run user:password -- <id> [USER|MODERATOR|ADMIN] with ACCOUNT_PASSWORD set (at least 8 characters and at most 72 UTF-8 bytes).');

  const { id, role, password } = value;
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.$transaction(async tx => {
    const current = await tx.user.findUniqueOrThrow({ where: { id } });
    const updated = await tx.user.update({
      where: { id },
      data: { passwordHash, role, email: current.email.trim().toLowerCase() },
    });
    await tx.refreshSession.deleteMany({ where: { userId: id } });
    return updated;
  });
  console.log(`Updated account ${user.id} (${user.role})`);
}

run().catch(error => {
  console.error(error.code === 'P2002' ? 'The normalized email is already in use.' : error.message);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
