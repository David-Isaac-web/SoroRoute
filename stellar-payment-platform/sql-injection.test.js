'use strict';

// ---------------------------------------------------------------------------
// #35 — Injection-safety audit (Prisma edition)
// ---------------------------------------------------------------------------
// The original audit asserted that hand-written SQL used `?` placeholders. With
// the migration to the Prisma ORM there is no hand-written SQL in application
// code at all — queries are built from structured objects, so user input can
// never be interpolated into a query string.
//
// These tests drive the public endpoints with classic injection payloads and
// assert that:
//   a) the app always returns a well-formed HTTP response (never crashes), and
//   b) the payload reaches Prisma only as a *bound argument value* inside the
//      structured `where` object — proving it is treated as data, not query.
// ---------------------------------------------------------------------------

const request = require('supertest');
const { normalizeNameTag } = require('./src/utils');

jest.mock('dotenv', () => ({ config: jest.fn() }));
jest.mock('pdfkit', () => jest.fn());
jest.mock('@stellar/stellar-sdk', () => ({
  Horizon: { Server: jest.fn() },
  StrKey: { isValidEd25519PublicKey: jest.fn(() => true) },
}));
jest.mock('./src/cleanup-cron', () => ({ scheduleCleanupJob: jest.fn() }));
jest.mock('./src/soft-delete-purge-cron', () => ({ scheduleSoftDeletePurgeJob: jest.fn() }));

jest.mock('redis', () => ({
  createClient: jest.fn(() => null),
}));

// bad-words ships as ESM; Jest runs in CJS mode — mock to avoid transform errors.
jest.mock('bad-words', () => {
  return jest.fn().mockImplementation(() => ({
    isProfane: jest.fn(() => false),
  }));
});

jest.mock('./prismaClient', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
    },
    $transaction: jest.fn((ops) => Promise.all(ops)),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    $queryRaw: jest.fn().mockResolvedValue([{ '1': 1 }]),
  },
  isPrismaConnectionError: jest.fn().mockReturnValue(false),
}));

const { prisma } = require('./prismaClient');

// Jest isolates each test file already. Reuse one app here so every payload
// exercises the same public route without repeatedly booting the server.
process.env.NODE_ENV = 'test';
const { app } = require('./server');

// ---------------------------------------------------------------------------
// Common SQL injection payloads
// ---------------------------------------------------------------------------
const INJECTION_PAYLOADS = [
  "' OR '1'='1",
  "'; DROP TABLE username_registry; --",
  "' UNION SELECT username, address, created_at FROM username_registry --",
  "1; SELECT * FROM username_registry",
  "' OR 1=1 --",
  "admin'--",
  '" OR ""="',
  "1' AND SLEEP(5)--",
];

// Recursively collect every string nested inside a Prisma `where` object.
const collectStrings = (obj, out = []) => {
  if (typeof obj === 'string') {
    out.push(obj);
  } else if (obj && typeof obj === 'object') {
    for (const v of Object.values(obj)) collectStrings(v, out);
  }
  return out;
};

beforeEach(() => {
  jest.clearAllMocks();
  prisma.user.findUnique.mockResolvedValue(null);
  prisma.user.findFirst.mockResolvedValue(null);
  prisma.user.create.mockResolvedValue({});
  prisma.user.count.mockResolvedValue(0);
  prisma.user.findMany.mockResolvedValue([]);
});

describe('#35 Injection safety — GET /federation (username lookup)', () => {
  test.each(INJECTION_PAYLOADS)(
    'payload is bound as a Prisma argument, never interpolated: %s',
    async (payload) => {
      const res = await request(app).get('/federation').query({ q: payload });

      // Well-formed response — handled, never an unhandled crash.
      expect([200, 400, 404]).toContain(res.status);

      if (res.status === 400) {
        expect(prisma.user.findFirst).not.toHaveBeenCalled();
        return;
      }

      expect(prisma.user.findFirst).toHaveBeenCalledTimes(1);
      const arg = prisma.user.findFirst.mock.calls[0][0];

      const normalized = normalizeNameTag(
        payload.includes('*') ? payload : `${payload}*localhost`,
      ).toLowerCase();
      // The entire payload is a single bound value of `where.username`.
      expect(arg.where.username).toBe(normalized);
      expect(collectStrings(arg.where)).toContain(normalized);
    },
  );
});

describe('#35 Injection safety — GET /lookup (exact address lookup)', () => {
  test.each(INJECTION_PAYLOADS)(
    'address payload is bound as a Prisma argument: %s',
    async (payload) => {
      const res = await request(app).get('/lookup').query({ address: payload });

      expect([200, 404]).toContain(res.status);

      expect(prisma.user.findFirst).toHaveBeenCalledTimes(1);
      const arg = prisma.user.findFirst.mock.calls[0][0];
      expect(arg.where.address).toBe(payload);
    },
  );
});

describe('#35 Injection safety — GET /users (paginated search)', () => {
  test.each(INJECTION_PAYLOADS)(
    'search payload is bound inside a structured contains filter: %s',
    async (payload) => {
      const res = await request(app).get('/users').query({ search: payload });

      expect(res.status).toBe(200);

      expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
      const arg = prisma.user.findMany.mock.calls[0][0];
      // The payload appears only as the value of a `contains` filter.
      const strings = collectStrings(arg.where);
      expect(strings).toContain(payload);
    },
  );
});

describe('#35 Injection safety — POST /register (address conflict check)', () => {
  test.each(INJECTION_PAYLOADS)(
    'address payload is bound as a Prisma argument: %s',
    async (payload) => {
      const res = await request(app)
        .post('/register')
        .send({ username: 'attacker', address: payload });

      // Either created (201) or rejected as a conflict (409) — never a crash.
      expect([201, 409]).toContain(res.status);

      // The address feeds the alias-count check as a bound Prisma argument.
      expect(prisma.user.count).toHaveBeenCalledTimes(1);
      const arg = prisma.user.count.mock.calls[0][0];
      expect(arg.where.address).toBe(payload);
    },
  );
});

// ---------------------------------------------------------------------------
// #39 — GET /admin/stats/routing assetCode validation
// ---------------------------------------------------------------------------
describe('#39 Injection safety — GET /admin/stats/routing (assetCode)', () => {
  const ADMIN_KEY = 'test-admin-key';

  beforeEach(() => {
    process.env.ADMIN_API_KEY = ADMIN_KEY;
    prisma.payment = { findMany: jest.fn().mockResolvedValue([]) };
  });

  it.each(INJECTION_PAYLOADS)('rejects assetCode payload %s with 400 INVALID_INPUT', async (payload) => {
    const res = await request(app)
      .get('/admin/stats/routing')
      .set('x-api-key', ADMIN_KEY)
      .query({ assetCode: payload });

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain('INVALID_INPUT');
    expect(prisma.payment.findMany).not.toHaveBeenCalled();
  });

  it('filters by a valid assetCode using a parameterized Prisma where clause', async () => {
    const res = await request(app)
      .get('/admin/stats/routing')
      .set('x-api-key', ADMIN_KEY)
      .query({ assetCode: 'USDC' });

    expect(res.status).toBe(200);
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ assetCode: 'USDC' }) }),
    );
  });
});
