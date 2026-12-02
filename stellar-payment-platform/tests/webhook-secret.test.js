'use strict';

const {
  encryptSecret,
  decryptSecret,
  isEncrypted,
  isConfigured,
  KEY_ENV,
} = require('../src/utils/webhookSecret');

const ORIGINAL_KEY = process.env[KEY_ENV];
const KEY = '11'.repeat(32);

beforeEach(() => {
  delete process.env[KEY_ENV];
});

afterAll(() => {
  if (ORIGINAL_KEY === undefined) delete process.env[KEY_ENV];
  else process.env[KEY_ENV] = ORIGINAL_KEY;
});

describe('webhook signing secret encryption', () => {
  test('passes through legacy plaintext when encryption is not configured', () => {
    expect(isConfigured()).toBe(false);
    expect(encryptSecret('merchant-secret')).toBe('merchant-secret');
    expect(decryptSecret('merchant-secret')).toBe('merchant-secret');
    expect(encryptSecret(null)).toBeNull();
    expect(encryptSecret(undefined)).toBeUndefined();
    expect(decryptSecret(null)).toBeNull();
    expect(decryptSecret(undefined)).toBeUndefined();
    expect(isEncrypted(null)).toBe(false);
    expect(isEncrypted('legacy-secret')).toBe(false);
  });

  test('encrypts and decrypts secrets with AES-GCM', () => {
    process.env[KEY_ENV] = KEY;

    const encrypted = encryptSecret('merchant-secret');

    expect(isConfigured()).toBe(true);
    expect(encrypted).toMatch(/^v1\.[^.]+\.[^.]+\.[^.]+$/);
    expect(isEncrypted(encrypted)).toBe(true);
    expect(encrypted).not.toContain('merchant-secret');
    expect(decryptSecret(encrypted)).toBe('merchant-secret');
    expect(encryptSecret(encrypted)).toBe(encrypted);
  });

  test('rejects a configured key that is not 32 bytes', () => {
    process.env[KEY_ENV] = 'abcd';
    expect(() => encryptSecret('merchant-secret')).toThrow(
      `${KEY_ENV} must be 32 bytes (64 hex characters)`,
    );
  });

  test('requires the key to decrypt ciphertext', () => {
    process.env[KEY_ENV] = KEY;
    const encrypted = encryptSecret('merchant-secret');
    delete process.env[KEY_ENV];

    expect(() => decryptSecret(encrypted)).toThrow(`${KEY_ENV} is required to decrypt webhook secrets`);
  });

  test('rejects unsupported ciphertext versions', () => {
    process.env[KEY_ENV] = KEY;
    expect(isEncrypted('v2.ciphertext')).toBe(true);
    expect(() => decryptSecret('v2.ciphertext')).toThrow(
      'Unsupported webhook secret format: v2',
    );
  });

  test('rejects ciphertext whose authentication tag has changed', () => {
    process.env[KEY_ENV] = KEY;
    const encrypted = encryptSecret('merchant-secret');
    const [version, iv, tag, ciphertext] = encrypted.split('.');
    const firstTagCharacter = tag[0] === 'A' ? 'B' : 'A';

    expect(() => decryptSecret(`${version}.${iv}.${firstTagCharacter}${tag.slice(1)}.${ciphertext}`))
      .toThrow();
  });
});
