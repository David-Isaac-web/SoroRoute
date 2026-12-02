const { logger } = require('./src/logger');
logger.info('--- PRISMA CLIENT INITIALIZED ---');
// ---------------------------------------------------------------------------
// Shared Prisma Client
// ---------------------------------------------------------------------------
// A single PrismaClient instance is reused across the server and the Horizon
// listener. Prisma manages its own connection pool internally, so there is no
// need for the manual generic-pool wiring the SQLite implementation required.
//
// The pool size and timeout can be tuned via the DATABASE_URL query string,
// e.g. ?connection_limit=10&pool_timeout=5
// ---------------------------------------------------------------------------

let prisma;

function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Adds Prisma connection-pool defaults to DATABASE_URL while preserving any
 * values already supplied by the deployment environment.
 */
function resolveDatasourceUrl(databaseUrl = process.env.DATABASE_URL) {
  if (typeof databaseUrl !== 'string' || databaseUrl.length === 0) {
    return databaseUrl;
  }

  try {
    const url = new URL(databaseUrl);
    if (!url.searchParams.has('connection_limit')) {
      url.searchParams.set(
        'connection_limit',
        String(positiveInteger(process.env.DB_POOL_SIZE, 10)),
      );
    }
    if (!url.searchParams.has('pool_timeout')) {
      url.searchParams.set(
        'pool_timeout',
        String(positiveInteger(process.env.DB_POOL_TIMEOUT, 30)),
      );
    }
    return url.toString();
  } catch {
    // Leave validation of malformed connection strings to Prisma itself.
    return databaseUrl;
  }
}

try {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set');
  }
  const { PrismaClient } = require('@prisma/client');
  prisma = new PrismaClient({
    datasources: { db: { url: resolveDatasourceUrl() } },
  });
} catch (err) {
  logger.warn('Prisma client not found. Using fallback mock for tests.');
  prisma = {
    user: {
      update: async () => {
        const e = new Error('P2025: mock - record not found');
        e.code = 'P2025';
        throw e;
      },
      findUnique: async () => null,
      findFirst: async () => null,
      findMany: async () => [],
      create: async () => ({}),
      count: async () => 0,
    },
    webhookDLQ: {
      findMany: async () => [],
      findUnique: async () => null,
      create: async () => ({}),
      delete: async () => ({}),
      update: async () => ({}),
    },
    auditLog: {
      findMany: async () => [],
      findUnique: async () => null,
      findFirst: async () => null,
      create: async (args) => args.data || {},
      count: async () => 0,
    },
    payment: {
      findMany: async () => [],
      findUnique: async () => null,
      findFirst: async () => null,
      create: async () => ({}),
      count: async () => 0,
      aggregate: async () => ({ _sum: { amount: 0, fee: 0 }, _count: { id: 0 } }),
      groupBy: async () => [],
    },
    webhook: {
      findUnique: async () => null,
      findFirst: async () => null,
      findMany: async () => [],
      create: async () => ({}),
      update: async () => ({}),
      delete: async () => ({}),
      count: async () => 0,
    },
    paymentIntent: {
      create: async (args) => args.data || {},
      findMany: async () => [],
      findUnique: async () => null,
      count: async () => 0,
    },
    $transaction: async (arg) => {
      if (typeof arg === 'function') {
        return arg(prisma);
      }
      return Promise.all(arg);
    },
    $queryRaw: async () => [],
  };
}

const withTransaction = async (callback) => {
  return await prisma.$transaction(async (tx) => {
    return await callback(tx);
  });
};

/**
 * Returns true when the error (or its direct Error.cause) is a Prisma
 * database-connection error (P10xx codes — connection refused, pool
 * timeout, etc.). Used by the global error handler to return 503
 * instead of 500 when Postgres is unreachable.
 */
function isPrismaConnectionError(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  if (code.startsWith('P10')) return true;
  const causeCode = typeof error?.cause?.code === 'string' ? error.cause.code : '';
  return causeCode.startsWith('P10');
}

module.exports = {
  prisma,
  isPrismaConnectionError,
  withTransaction,
  resolveDatasourceUrl,
};
