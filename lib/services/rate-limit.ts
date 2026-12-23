import { headers } from 'next/headers';
import { AppError, ConfigurationError, ServiceUnavailableError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { auth } from '@/auth';
import { Redis } from '@upstash/redis';

export type RateLimitCategory = 
  | 'AUTHENTICATION'
  | 'PUBLIC_FORMS'
  | 'FINANCIAL'
  | 'SENSITIVE_FILES'
  | 'ADMINISTRATIVE'
  | 'ADMINISTRATIVE_READ'
  | 'PUBLIC_PRICING'
  | 'OTP_VERIFICATION'
  | 'OTP_RESEND'
  | 'OTP_RESEND_COOLDOWN';

interface RateLimitConfig {
  maxRequests: number;
  windowMs: number;
}

const CATEGORY_CONFIG: Record<RateLimitCategory, RateLimitConfig> = {
  AUTHENTICATION: { maxRequests: 5, windowMs: 15 * 60 * 1000 }, // 5 attempts per 15 minutes
  PUBLIC_FORMS: { maxRequests: 10, windowMs: 10 * 60 * 1000 }, // 10 forms per 10 minutes
  FINANCIAL: { maxRequests: 15, windowMs: 15 * 60 * 1000 },    // 15 financial ops per 15 minutes
  SENSITIVE_FILES: { maxRequests: 180, windowMs: 15 * 60 * 1000 }, // 180 file downloads per 15 minutes
  ADMINISTRATIVE: { maxRequests: 300, windowMs: 15 * 60 * 1000 }, // 300 admin mutations per 15 minutes
  ADMINISTRATIVE_READ: { maxRequests: 600, windowMs: 15 * 60 * 1000 }, // 600 admin reads/navigation per 15 minutes
  PUBLIC_PRICING: { maxRequests: process.env.NODE_ENV === 'test' ? 10 : 100, windowMs: 15 * 60 * 1000 }, // 100 pricing requests per 15 min
  OTP_VERIFICATION: { maxRequests: 5, windowMs: 15 * 60 * 1000 }, // 5 attempts per 15 minutes
  OTP_RESEND: { maxRequests: 5, windowMs: 15 * 60 * 1000 },       // Max 5 resends per 15 min
  OTP_RESEND_COOLDOWN: { maxRequests: 1, windowMs: 60 * 1000 },   // 60-second server-side cooldown
};

const UNAUTHENTICATED_CATEGORIES = new Set<RateLimitCategory>([
  'AUTHENTICATION',
  'PUBLIC_FORMS',
  'PUBLIC_PRICING',
  'OTP_VERIFICATION',
  'OTP_RESEND',
  'OTP_RESEND_COOLDOWN',
]);

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

interface RateLimitStore {
  increment(key: string, windowMs: number): Promise<RateLimitRecord>;
  reset(key: string): Promise<void>;
}

class InMemoryRateLimitStore implements RateLimitStore {
  private store = new Map<string, RateLimitRecord>();

  async increment(key: string, windowMs: number): Promise<RateLimitRecord> {
    const now = Date.now();
    
    // Cleanup probabilistically
    if (Math.random() < 0.05) {
      for (const [k, v] of this.store.entries()) {
        if (v.resetAt < now) this.store.delete(k);
      }
    }

    let record = this.store.get(key);
    if (!record || record.resetAt < now) {
      record = { count: 0, resetAt: now + windowMs };
    }
    record.count++;
    this.store.set(key, record);
    
    return record;
  }

  async reset(key: string): Promise<void> {
    this.store.delete(key);
  }
}

const REDIS_TIMEOUT_MS = 1200;

function withRedisTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Upstash Redis ${label} timed out after ${REDIS_TIMEOUT_MS}ms`));
    }, REDIS_TIMEOUT_MS);
    promise.then(
      (val) => {
        if (timer) clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      }
    );
  });
}

class UpstashRedisRateLimitStore implements RateLimitStore {
  private redis: Redis;

  constructor() {
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    
    if (!url || !token) {
      throw new ConfigurationError('Upstash Redis configuration is missing (UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN).');
    }
    this.redis = new Redis({ url, token });
  }

  async increment(key: string, windowMs: number): Promise<RateLimitRecord> {
    const envPrefix = process.env.VERCEL_ENV || process.env.NODE_ENV || 'development';
    const prefix = `${envPrefix}:rate-limit:`;
    const redisKey = `${prefix}${key}`;
    
    const pipeline = this.redis.pipeline();
    pipeline.incr(redisKey);
    pipeline.pttl(redisKey);
    const results = await withRedisTimeout(pipeline.exec(), 'pipeline.exec');
    
    const count = results[0] as number;
    const pttl = results[1] as number;
    
    let resetAt = Date.now();
    
    if (count === 1 || pttl === -1) {
      await withRedisTimeout(this.redis.pexpire(redisKey, windowMs), 'pexpire');
      resetAt += windowMs;
    } else {
      resetAt += (pttl > 0 ? pttl : windowMs);
    }
    
    return { count, resetAt };
  }

  async reset(key: string): Promise<void> {
    const envPrefix = process.env.VERCEL_ENV || process.env.NODE_ENV || 'development';
    const prefix = `${envPrefix}:rate-limit:`;
    const redisKey = `${prefix}${key}`;
    await withRedisTimeout(this.redis.del(redisKey), 'del');
  }
}

export class RateLimitError extends AppError {
  constructor(public retryAfterSeconds: number) {
    super('Too Many Requests', 'RATE_LIMIT_EXCEEDED', 429);
  }
}

export class RateLimitService {
  private static storeInstance: RateLimitStore | null = null;

  private static getStore(): RateLimitStore {
    if (this.storeInstance) return this.storeInstance;

    const isProduction = process.env.NODE_ENV === 'production';
    const hasUpstash = !!process.env.UPSTASH_REDIS_REST_URL && !!process.env.UPSTASH_REDIS_REST_TOKEN;

    if (hasUpstash) {
      this.storeInstance = new UpstashRedisRateLimitStore();
    } else {
      if (isProduction) {
        logger.warn('UPSTASH_REDIS_REST_URL not configured. Using in-memory rate limiter in production.');
      } else {
        logger.warn('Using in-memory rate limiter. This is unsafe for multi-instance deployments.');
      }
      this.storeInstance = new InMemoryRateLimitStore();
    }

    return this.storeInstance;
  }

  /**
   * Evaluates the rate limit for a specific action and category.
   * Throws RateLimitError if exceeded.
   */
  static async checkLimit(category: RateLimitCategory, customIdentifier?: string): Promise<void> {
    if (process.env.RATE_LIMIT_ENABLED === 'false') {
      return; 
    }

    const skipAuth = UNAUTHENTICATED_CATEGORIES.has(category);
    const identifier = customIdentifier || await this.getIdentifier(skipAuth);
    const key = `${category}:${identifier}`;
    const config = CATEGORY_CONFIG[category];

    const store = this.getStore();

    try {
      const record = await store.increment(key, config.windowMs);
      
      if (record.count > config.maxRequests) {
        const retryAfterSeconds = Math.max(1, Math.ceil((record.resetAt - Date.now()) / 1000));
        
        const hashedId = Buffer.from(identifier).toString('base64').substring(0, 8);
        logger.warn(`Rate limit exceeded`, { category, identifier: hashedId });

        throw new RateLimitError(retryAfterSeconds);
      }
    } catch (error) {
      if (error instanceof RateLimitError) throw error;

      logger.warn(`RateLimitStore failure for ${category}, falling back gracefully`, { error: (error as any)?.message || error });
    }
  }

  /**
   * Resets the limit for a specific category/identifier. Useful on successful auth.
   */
  static async resetLimit(category: RateLimitCategory): Promise<void> {
     const identifier = await this.getIdentifier(UNAUTHENTICATED_CATEGORIES.has(category));
     const key = `${category}:${identifier}`;
     const store = this.getStore();
     
     try {
       await store.reset(key);
     } catch (error) {
       logger.error('RateLimitStore failure during reset', { error });
     }
  }

  private static async getIdentifier(skipAuth: boolean = false): Promise<string> {
    let ip = 'unknown-ip';
    
    try {
      const headersList = await headers();
      const forwardedFor = headersList.get('x-forwarded-for');
      const realIp = headersList.get('x-real-ip');
      
      if (realIp) {
         ip = realIp;
      } else if (forwardedFor) {
         ip = forwardedFor.split(',')[0].trim();
      }
    } catch {
      // Ignored outside request context (e.g. scripts)
    }

    if (!skipAuth) {
      try {
        const session = await auth();
        if (session?.user?.id) {
          return `user:${session.user.id}:${ip}`;
        }
      } catch {
        // Ignored
      }
    }

    return `ip:${ip}`;
  }
}
