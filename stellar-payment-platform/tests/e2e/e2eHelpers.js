'use strict';

const { randomUUID } = require('crypto');

// Prefix shared by every record an e2e suite creates. The random suffix scopes
// records to a single run so cleanup never touches another run's data.
// Alphanumeric only and short enough to pass username validation (3-20 chars).
function e2ePrefix() {
  return `e2etest${randomUUID().replace(/-/g, '').slice(0, 6)}`;
}

// Delete every record in `store` whose username starts with `prefix`.
async function apiRequest(baseUrl, { method = 'GET', path = '/', query, body, headers = {} } = {}) {
  const url = new URL(path, baseUrl);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }

  const requestHeaders = { ...headers };
  const options = { method, headers: requestHeaders };
  if (body !== undefined) {
    if (!Object.keys(requestHeaders).some((key) => key.toLowerCase() === 'content-type')) {
      requestHeaders['content-type'] = 'application/json';
    }
    options.body = JSON.stringify(body);
  }

  const response = await fetch(url, options);
  const text = await response.text();
  let parsedBody = text;
  try {
    parsedBody = text ? JSON.parse(text) : null;
  } catch {
    // Preserve non-JSON responses as text for diagnostics.
  }
  return { status: response.status, headers: response.headers, body: parsedBody, text };
}

async function waitFor(predicate, { timeoutMs = 30000, intervalMs = 250 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await predicate();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(`Condition was not met within ${timeoutMs} ms`);
}

async function purgeTestRecords(prefix, paymentIntentId) {
  if (!process.env.E2E_DB_URL) return;

  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient({
    datasources: { db: { url: process.env.E2E_DB_URL } },
  });
  try {
    if (paymentIntentId) {
      await prisma.paymentIntent.deleteMany({ where: { id: paymentIntentId } });
    }
    await prisma.user.deleteMany({
      where: { username: { startsWith: prefix } },
    });
  } finally {
    await prisma.$disconnect();
  }
}

module.exports = { e2ePrefix, apiRequest, waitFor, purgeTestRecords };
