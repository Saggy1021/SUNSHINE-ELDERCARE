import { PrismaClient } from "@prisma/client"

/**
 * DATABASE_URL guard — validated at runtime when first accessed, NOT at build time.
 * This allows Next.js static analysis and builds to proceed correctly even when
 * DATABASE_URL is not present in a CI/build-only environment.
 */

function redactAuditMetadata(metadata: any): any {
  if (!metadata || typeof metadata !== 'object') return metadata;

  if (Array.isArray(metadata)) {
    return metadata.map(redactAuditMetadata);
  }

  const isSensitiveKey = (key: string): boolean => {
    const k = key.toLowerCase();

    // Explicit exclusions for common safe fields that might falsely trigger naive matchers
    if (k === 'publickey' || k === 'keyboard' || k === 'status') return false;

    // Direct matches for exact terms
    const exactMatches = ['token', 'tokenhash', 'token_hash', 'credential', 'credentials', 'password', 'secret', 'authorization'];
    if (exactMatches.includes(k)) return true;

    // Robust regex matching common variations of sensitive fields
    const sensitiveRegex = /password|secret|credential|authorization|api[-_]?key|private[-_]?key|signing[-_]?key|stripe[-_]?key|razorpay[-_]?signature|access[-_]?token|refresh[-_]?token|auth[-_]?token|csrf[-_]?token|auth[-_]?header/i;
    return sensitiveRegex.test(key);
  };

  const redacted = { ...metadata };
  for (const key of Object.keys(redacted)) {
    const value = redacted[key];
    const isObj = typeof value === 'object' && value !== null;

    if (isSensitiveKey(key)) {
      if (isObj && !Array.isArray(value)) {
        redacted[key] = redactAuditMetadata(value);
      } else {
        redacted[key] = '[REDACTED]';
      }
    } else if (isObj) {
      redacted[key] = redactAuditMetadata(value);
    }
  }
  return redacted;
}

function getOptimizedDatabaseUrl(): string | undefined {
  const url = process.env.DATABASE_URL;
  if (!url) return undefined;

  try {
    // When connecting to Supabase PgBouncer / Supavisor pooler (or any Postgres URL with connection_limit=1),
    // ensure serverless transaction mode and adequate per-instance pool capacity for Promise.all bursts:
    // 1. Port 6543 (Transaction mode) instead of Port 5432 (Session mode with small pool size)
    // 2. pgbouncer=true to disable prepared statements incompatible with transaction mode
    // 3. connection_limit >= 10 prevents P2024 10s timeouts caused by env vars set to connection_limit=1
    // 4. pool_timeout=20 gives bounded headroom during cold bursts
    const isSupabasePooler = url.includes('.pooler.supabase.com');
    const hasSingleConnectionLimit = url.includes('connection_limit=1') && !/connection_limit=1\d/.test(url);

    if (isSupabasePooler || hasSingleConnectionLimit) {
      const parsed = new URL(url);
      if (isSupabasePooler && (!parsed.port || parsed.port === '5432')) {
        parsed.port = '6543';
      }
      if (isSupabasePooler) {
        parsed.searchParams.set('pgbouncer', 'true');
      }
      const currentLimit = Number(parsed.searchParams.get('connection_limit') || '0');
      if (!Number.isFinite(currentLimit) || currentLimit < 10) {
        parsed.searchParams.set('connection_limit', '10');
      }
      if (!parsed.searchParams.has('pool_timeout')) {
        parsed.searchParams.set('pool_timeout', '20');
      }
      return parsed.toString();
    }
  } catch (e) {
    console.warn('[db] Failed to optimize DATABASE_URL, using original:', e);
  }

  return url;
}

function createPrismaClient() {

  if (!process.env.DATABASE_URL) {
    // In production, this will throw clearly when a DB call is first attempted.
    // During static build analysis, no DB calls are made so this is safe.
    if (process.env.NODE_ENV === "production") {
      console.error(
        "[FATAL] DATABASE_URL environment variable is not set. " +
        "The application cannot connect to the database. " +
        "Set DATABASE_URL in your production environment before starting the server."
      )
    }
    // Still allow client creation — PrismaClient itself validates on connect
  }
  const optimizedUrl = getOptimizedDatabaseUrl();
  const client = new PrismaClient({
    ...(optimizedUrl ? { datasources: { db: { url: optimizedUrl } } } : {}),
    log:
      process.env.NODE_ENV === "development"
        ? ["error", "warn"]
        : ["error"],
  })
  client.$use(async (params, next) => {
    if (params.model === 'AuditLog') {
      if (params.action === 'create' || params.action === 'update' || params.action === 'upsert') {
        const target = params.action === 'upsert' ? params.args.create : params.args.data;
        if (target && target.metadata) {
          target.metadata = redactAuditMetadata(target.metadata);
        }
        if (params.action === 'upsert' && params.args.update && params.args.update.metadata) {
          params.args.update.metadata = redactAuditMetadata(params.args.update.metadata);
        }
      } else if (params.action === 'createMany' || params.action === 'createManyAndReturn') {
        if (params.args && params.args.data) {
          const dataArray = Array.isArray(params.args.data) ? params.args.data : [params.args.data];
          for (const item of dataArray) {
            if (item && item.metadata) item.metadata = redactAuditMetadata(item.metadata);
          }
        }
      } else if (params.action === 'updateMany') {
        if (params.args && params.args.data && params.args.data.metadata) {
          params.args.data.metadata = redactAuditMetadata(params.args.data.metadata);
        }
      }
    }
    return next(params);
  });
  return client;
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * Singleton PrismaClient instance.
 *
 * All services MUST import `db` from this module.
 * Do NOT instantiate PrismaClient anywhere else in the codebase.
 * This prevents connection pool exhaustion during Next.js hot reload.
 */
export const db = globalForPrisma.prisma ?? createPrismaClient()

globalForPrisma.prisma = db

