const fs = require('node:fs');
const { randomBytes } = require('node:crypto');

const template = fs.readFileSync('.env.example', 'utf8');
const config = template.replaceAll(/JWT_(ACCESS|REFRESH)_SECRET=/g, key =>
  key + randomBytes(48).toString('hex')
);
try {
  fs.writeFileSync('.env', config, { flag: 'wx', mode: 0o600 });
  console.log('Created .env');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('.env already exists');
}
