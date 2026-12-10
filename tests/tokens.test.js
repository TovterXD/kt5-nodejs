const { newRefresh, sign, verify } = require('../src/config/tokens');
const secret = 'test-secret-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';

test('JWT utility verifies the subject and rejects refresh tokens as access tokens', () => {
  const token = sign(42, secret, 'access', 900);
  expect(verify(token, secret, 'access')).toMatchObject({ sub: '42', type: 'access' });
  expect(() => verify(newRefresh(42, secret).token, secret, 'access')).toThrow();
});

test('JWT utility rejects expired access tokens', () => {
  const expired = sign(42, secret, 'access', -1);
  expect(() => verify(expired, secret, 'access')).toThrow('jwt expired');
});
