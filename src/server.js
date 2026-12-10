const { createServer } = require('node:http');
const attachChat = require('./chat');
const { port, prisma } = require('./config');
const createApp = require('./app');

async function start() {
  const app = createApp();
  await prisma.$connect();
  const server = createServer(app);
  attachChat(server);
  server.listen(port, () => console.log(`Чат: http://localhost:${port}/chat/ | Swagger: http://localhost:${port}/api-docs/`));
}

start().catch(async error => {
  console.error(error.message);
  await prisma.$disconnect();
  process.exitCode = 1;
});
