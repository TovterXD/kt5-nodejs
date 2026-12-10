const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const swaggerUi = require('swagger-ui-express');
const swagger = require('./config/swagger.json');
const { tokenConfig } = require('./config/tokens');
const { authenticate, allowRoles } = require('./middleware/auth');
const authRoutes = require('./routes/auth');
const errorHandler = require('./middleware/errorHandler');

function createApp() {
  const app = express();
  const production = app.get('env') === 'production';
  const secrets = tokenConfig();
  const requireAuth = authenticate(secrets.accessSecret);

  app.use(helmet({
    contentSecurityPolicy: production ? {} : { directives: { upgradeInsecureRequests: null } },
  }));
  app.use(cookieParser());
  app.use('/chat', express.static(path.join(__dirname, '../public/chat')));
  app.get('/api-docs.json', (req, res) => res.json(swagger));
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swagger));
  app.get('/', (req, res) => res.json({ message: 'Blog API', docs: '/api-docs/', posts: '/api/posts', chat: '/chat/' }));
  app.use('/auth', authRoutes({ ...secrets, requireAuth, production }));
  app.use(express.json({ limit: '10kb' }));
  app.use('/api/users', requireAuth, allowRoles('MODERATOR', 'ADMIN'), require('./routes/users'));
  app.use('/api/posts', requireAuth, require('./routes/posts'));
  app.use('/admin/users', requireAuth, allowRoles('ADMIN'), require('./routes/admin'));
  app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
  app.use(errorHandler);
  return app;
}

module.exports = createApp;
