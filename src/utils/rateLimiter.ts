/**
 * Rate Limiter Utility - Token bucket and sliding window implementations
 */

import { RateLimitError } from '../types/index.js';
import type { DataSource } from '../types/index.js';
import { logger } from './logger.js';

const log = logger.child({ module: 'rateLimiter' });

export interface RateLimitConfig {
  requestsPerMinute: number;
  requestsPerHour?: number;
  requestsPerDay?: number;
  burstLimit?: number;
  retryAfterMs?: number;
}

export interface RateLimitStatus {
  remaining: number;
  resetAt: Date;
  limited: boolean;
}

// Token bucket for smooth rate limiting
class TokenBucket {
  private tokens: number;
  private lastRefill: number;
  private readonly maxTokens: number;
  private readonly refillRate: number; // tokens per ms

  constructor(maxTokens: number, refillRatePerSecond: number) {
    this.maxTokens = maxTokens;
    this.tokens = maxTokens;
    this.refillRate = refillRatePerSecond / 1000;
    this.lastRefill = Date.now();
  }

  tryConsume(tokens = 1): boolean {
    this.refill();

    if (this.tokens >= tokens) {
      this.tokens -= tokens;
      return true;
    }

    return false;
  }

  getStatus(): { tokens: number; maxTokens: number } {
    this.refill();
    return { tokens: this.tokens, maxTokens: this.maxTokens };
  }

  private refill(): void {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    const tokensToAdd = elapsed * this.refillRate;

    this.tokens = Math.min(this.maxTokens, this.tokens + tokensToAdd);
    this.lastRefill = now;
  }

  timeUntilTokens(tokens = 1): number {
    this.refill();
    if (this.tokens >= tokens) return 0;
    const tokensNeeded = tokens - this.tokens;
    return Math.ceil(tokensNeeded / this.refillRate);
  }
}

// Sliding window for accurate per-minute/hour limits
class SlidingWindow {
  private timestamps: number[] = [];
  private readonly windowMs: number;
  private readonly maxRequests: number;

  constructor(windowMs: number, maxRequests: number) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
  }

  tryConsume(): boolean {
    this.cleanup();

    if (this.timestamps.length >= this.maxRequests) {
      return false;
    }

    this.timestamps.push(Date.now());
    return true;
  }

  getStatus(): { remaining: number; resetAt: Date } {
    this.cleanup();
    const remaining = Math.max(0, this.maxRequests - this.timestamps.length);
    const resetAt = new Date(
      this.timestamps.length > 0
        ? this.timestamps[0] + this.windowMs
        : Date.now() + this.windowMs
    );
    return { remaining, resetAt };
  }

  private cleanup(): void {
    const cutoff = Date.now() - this.windowMs;
    this.timestamps = this.timestamps.filter((ts) => ts > cutoff);
  }
}

// Combined rate limiter per API source
class SourceRateLimiter {
  private minuteWindow: SlidingWindow;
  private hourWindow?: SlidingWindow;
  private dayWindow?: SlidingWindow;
  private burstBucket?: TokenBucket;
  private source: DataSource;
  private config: RateLimitConfig;

  constructor(source: DataSource, config: RateLimitConfig) {
    this.source = source;
    this.config = config;
    this.minuteWindow = new SlidingWindow(60000, config.requestsPerMinute);

    if (config.requestsPerHour) {
      this.hourWindow = new SlidingWindow(3600000, config.requestsPerHour);
    }

    if (config.requestsPerDay) {
      this.dayWindow = new SlidingWindow(86400000, config.requestsPerDay);
    }

    if (config.burstLimit) {
      this.burstBucket = new TokenBucket(
        config.burstLimit,
        config.requestsPerMinute / 60
      );
    }
  }

  async acquire(): Promise<void> {
    // Check burst limit first
    if (this.burstBucket && !this.burstBucket.tryConsume()) {
      const waitTime = this.burstBucket.timeUntilTokens();
      log.warn({ source: this.source, waitTime }, 'Burst limit hit, waiting');
      await this.delay(waitTime);
      return this.acquire();
    }

    // Check minute window
    if (!this.minuteWindow.tryConsume()) {
      const status = this.minuteWindow.getStatus();
      const waitTime = status.resetAt.getTime() - Date.now();
      log.warn({ source: this.source, waitTime }, 'Minute rate limit hit');
      throw new RateLimitError(this.source, waitTime);
    }

    // Check hour window
    if (this.hourWindow && !this.hourWindow.tryConsume()) {
      const status = this.hourWindow.getStatus();
      const waitTime = status.resetAt.getTime() - Date.now();
      log.warn({ source: this.source, waitTime }, 'Hourly rate limit hit');
      throw new RateLimitError(this.source, waitTime);
    }

    // Check day window
    if (this.dayWindow && !this.dayWindow.tryConsume()) {
      const status = this.dayWindow.getStatus();
      const waitTime = status.resetAt.getTime() - Date.now();
      log.warn({ source: this.source, waitTime }, 'Daily rate limit hit');
      throw new RateLimitError(this.source, waitTime);
    }
  }

  getStatus(): RateLimitStatus {
    const minuteStatus = this.minuteWindow.getStatus();
    return {
      remaining: minuteStatus.remaining,
      resetAt: minuteStatus.resetAt,
      limited: minuteStatus.remaining === 0,
    };
  }

  updateFromHeaders(headers: {
    remaining?: number;
    reset?: number;
    retryAfter?: number;
  }): void {
    // Some APIs return rate limit info in headers
    // This method allows updating internal state based on actual API responses
    if (headers.retryAfter) {
      log.info(
        { source: this.source, retryAfter: headers.retryAfter },
        'API returned retry-after header'
      );
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// Default rate limits for each source
const DEFAULT_LIMITS: Record<DataSource, RateLimitConfig> = {
  uspto: {
    requestsPerMinute: 50,
    requestsPerHour: 1000,
    burstLimit: 10,
  },
  lens: {
    requestsPerMinute: 30,
    requestsPerHour: 500,
    burstLimit: 5,
  },
  sec: {
    requestsPerMinute: 10, // SEC has strict limits
    requestsPerHour: 100,
    burstLimit: 3,
  },
  courtlistener: {
    requestsPerMinute: 60,
    requestsPerHour: 1000,
    burstLimit: 10,
  },
  openalex: {
    requestsPerMinute: 100, // Polite pool with email
    requestsPerHour: 5000,
    burstLimit: 20,
  },
  federal_register: {
    requestsPerMinute: 60,
    requestsPerHour: 1000,
    burstLimit: 10,
  },
  congress: {
    requestsPerMinute: 60,
    requestsPerHour: 1000,
    burstLimit: 10,
  },
  microsoft_graph: {
    requestsPerMinute: 120,
    requestsPerHour: 3600,
    burstLimit: 20,
  },
  context: {
    requestsPerMinute: 1000, // Local, so high limit
    burstLimit: 100,
  },
};

// Global rate limiter manager
class RateLimiterManager {
  private limiters = new Map<DataSource, SourceRateLimiter>();

  constructor() {
    // Initialize limiters for all sources
    for (const [source, config] of Object.entries(DEFAULT_LIMITS)) {
      this.limiters.set(
        source as DataSource,
        new SourceRateLimiter(source as DataSource, config)
      );
    }
  }

  getLimiter(source: DataSource): SourceRateLimiter {
    let limiter = this.limiters.get(source);
    if (!limiter) {
      // Create with default config
      limiter = new SourceRateLimiter(source, {
        requestsPerMinute: 60,
        burstLimit: 10,
      });
      this.limiters.set(source, limiter);
    }
    return limiter;
  }

  async acquire(source: DataSource): Promise<void> {
    return this.getLimiter(source).acquire();
  }

  getStatus(source: DataSource): RateLimitStatus {
    return this.getLimiter(source).getStatus();
  }

  getAllStatus(): Record<DataSource, RateLimitStatus> {
    const status: Partial<Record<DataSource, RateLimitStatus>> = {};
    for (const [source, limiter] of this.limiters) {
      status[source] = limiter.getStatus();
    }
    return status as Record<DataSource, RateLimitStatus>;
  }

  setCustomLimits(source: DataSource, config: RateLimitConfig): void {
    this.limiters.set(source, new SourceRateLimiter(source, config));
    log.info({ source, config }, 'Custom rate limits set');
  }
}

// Export singleton
export const rateLimiter = new RateLimiterManager();

export default rateLimiter;
