const jwt = require('jsonwebtoken');
const logger = require('../logger');

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_ISSUER = process.env.JWT_ISSUER;
const JWT_SECRET_BYTES = Buffer.byteLength(JWT_SECRET || '', 'utf8');

if (JWT_SECRET_BYTES < 32) {
  throw new Error('JWT_SECRET must be at least 32 bytes.');
}

if (JWT_SECRET_BYTES <= 64) {
  logger.warn('JWT_SECRET is between 32 and 64 bytes; use a secret longer than 64 bytes.');
}

/**
 * Sign a JWT payload.
 * @param {object} payload
 * @param {object} [options]
 * @returns {string}
 */
function signToken(payload, options = {}) {
  return jwt.sign(payload, JWT_SECRET, {
    ...options,
    issuer: JWT_ISSUER,
  });
}

/**
 * Verify a JWT and return its decoded payload.
 * @param {string} token
 * @returns {object}
 */
function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET, {
    issuer: JWT_ISSUER,
  });
}

module.exports = {
  signToken,
  verifyToken,
};
