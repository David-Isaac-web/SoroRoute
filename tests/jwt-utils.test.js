jest.mock('../src/logger', () => ({ warn: jest.fn() }));

const jwt = require('jsonwebtoken');
const originalIssuer = process.env.JWT_ISSUER;
const originalSecret = process.env.JWT_SECRET;
const TEST_SECRET = 'test-secret-'.repeat(6);

process.env.JWT_SECRET = TEST_SECRET;
process.env.JWT_ISSUER = 'stellar-tags';

const { signToken, verifyToken } = require('../src/utils/jwt');

describe('JWT utils', () => {
  afterAll(() => {
    if (originalIssuer === undefined) {
      delete process.env.JWT_ISSUER;
    } else {
      process.env.JWT_ISSUER = originalIssuer;
    }
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  });

  it('rejects a short JWT_SECRET during module startup', () => {
    process.env.JWT_SECRET = 's'.repeat(31);
    jest.resetModules();

    expect(() => require('../src/utils/jwt')).toThrow(
      'JWT_SECRET must be at least 32 bytes.',
    );

    process.env.JWT_SECRET = TEST_SECRET;
    jest.resetModules();
  });

  it('warns during startup when JWT_SECRET is between 32 and 64 bytes', () => {
    process.env.JWT_SECRET = '\u00e9'.repeat(16);
    jest.resetModules();
    const logger = require('../src/logger');

    require('../src/utils/jwt');

    expect(logger.warn).toHaveBeenCalledWith(
      'JWT_SECRET is between 32 and 64 bytes; use a secret longer than 64 bytes.',
    );

    process.env.JWT_SECRET = TEST_SECRET;
    jest.resetModules();
  });

  it('signs tokens with the configured issuer', () => {
    const token = signToken({ sub: 'user-1' });
    const decoded = jwt.decode(token);
    expect(decoded.iss).toBe('stellar-tags');
  });

  it('accepts a token with the correct issuer', () => {
    const token = signToken({ sub: 'user-1' });
    const payload = verifyToken(token);
    expect(payload.sub).toBe('user-1');
    expect(payload.iss).toBe('stellar-tags');
  });

  it('rejects a token with an incorrect issuer', () => {
    const token = jwt.sign({ sub: 'user-1' }, process.env.JWT_SECRET, {
      issuer: 'attacker',
      expiresIn: '1h',
    });
    expect(() => verifyToken(token)).toThrow();
  });
});
