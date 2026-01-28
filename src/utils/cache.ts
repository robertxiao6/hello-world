/**
 * Cache Utility - In-memory and Redis caching support
 */

import { Redis } from 'ioredis';
import { createHash } from 'crypto';
import { logger } from './logger.js';

const log = logger.child({ module: 'cache' });

export interface CacheOptions {
  ttl?: number; // Time to live in seconds
  prefix?: string;
}

export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  expiresAt: number;
}

// In-memory cache with LRU eviction
class MemoryCache {
  private cache = new Map<string, CacheEntry<unknown>>();
  private maxSize: number;

  constructor(maxSize = 1000) {
    this.maxSize = maxSize;
  }

  get<T>(key: string): T | null {
    const entry = this.cache.get(key) as CacheEntry<T> | undefined;
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }

    // Move to end (most recently used)
    this.cache.delete(key);
    this.cache.set(key, entry);

    return entry.data;
  }

  set<T>(key: string, data: T, ttl: number): void {
    // Evict oldest entries if at max size
    if (this.cache.size >= this.maxSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }

    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      expiresAt: Date.now() + ttl * 1000,
    });
  }

  delete(key: string): boolean {
    return this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }

  has(key: string): boolean {
    const entry = this.cache.get(key);
    if (!entry) return false;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return false;
    }
    return true;
  }

  size(): number {
    return this.cache.size;
  }

  // Clean up expired entries
  prune(): number {
    const now = Date.now();
    let pruned = 0;
    for (const [key, entry] of this.cache.entries()) {
      if (now > entry.expiresAt) {
        this.cache.delete(key);
        pruned++;
      }
    }
    return pruned;
  }
}

// Redis-backed cache
class RedisCache {
  private client: Redis | null = null;
  private connected = false;

  async connect(): Promise<boolean> {
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) {
      log.warn('REDIS_URL not configured, Redis cache disabled');
      return false;
    }

    try {
      this.client = new Redis(redisUrl, {
        password: process.env.REDIS_PASSWORD || undefined,
        retryStrategy: (times) => {
          if (times > 3) return null;
          return Math.min(times * 100, 3000);
        },
      });

      this.client.on('error', (err) => {
        log.error({ err }, 'Redis connection error');
        this.connected = false;
      });

      this.client.on('connect', () => {
        log.info('Redis connected');
        this.connected = true;
      });

      await this.client.ping();
      this.connected = true;
      return true;
    } catch (error) {
      log.error({ error }, 'Failed to connect to Redis');
      return false;
    }
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.client || !this.connected) return null;

    try {
      const data = await this.client.get(key);
      if (!data) return null;
      return JSON.parse(data) as T;
    } catch (error) {
      log.error({ error, key }, 'Redis get error');
      return null;
    }
  }

  async set<T>(key: string, data: T, ttl: number): Promise<boolean> {
    if (!this.client || !this.connected) return false;

    try {
      await this.client.setex(key, ttl, JSON.stringify(data));
      return true;
    } catch (error) {
      log.error({ error, key }, 'Redis set error');
      return false;
    }
  }

  async delete(key: string): Promise<boolean> {
    if (!this.client || !this.connected) return false;

    try {
      await this.client.del(key);
      return true;
    } catch (error) {
      log.error({ error, key }, 'Redis delete error');
      return false;
    }
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.quit();
      this.connected = false;
    }
  }

  isConnected(): boolean {
    return this.connected;
  }
}

// Unified cache that uses both memory and Redis
export class Cache {
  private memory: MemoryCache;
  private redis: RedisCache;
  private prefix: string;
  private defaultTTL: number;

  constructor(options: { prefix?: string; defaultTTL?: number; maxMemorySize?: number } = {}) {
    this.prefix = options.prefix || 'lra:';
    this.defaultTTL = options.defaultTTL || 3600; // 1 hour default
    this.memory = new MemoryCache(options.maxMemorySize);
    this.redis = new RedisCache();

    // Prune memory cache periodically
    setInterval(() => {
      const pruned = this.memory.prune();
      if (pruned > 0) {
        log.debug({ pruned }, 'Pruned expired cache entries');
      }
    }, 60000); // Every minute
  }

  async initialize(): Promise<void> {
    await this.redis.connect();
  }

  private buildKey(key: string): string {
    return `${this.prefix}${key}`;
  }

  async get<T>(key: string): Promise<T | null> {
    const fullKey = this.buildKey(key);

    // Try memory first
    const memResult = this.memory.get<T>(fullKey);
    if (memResult !== null) {
      log.debug({ key }, 'Cache hit (memory)');
      return memResult;
    }

    // Try Redis
    const redisResult = await this.redis.get<T>(fullKey);
    if (redisResult !== null) {
      log.debug({ key }, 'Cache hit (redis)');
      // Populate memory cache
      this.memory.set(fullKey, redisResult, this.defaultTTL);
      return redisResult;
    }

    log.debug({ key }, 'Cache miss');
    return null;
  }

  async set<T>(key: string, data: T, ttl?: number): Promise<void> {
    const fullKey = this.buildKey(key);
    const actualTTL = ttl || this.defaultTTL;

    // Set in memory
    this.memory.set(fullKey, data, actualTTL);

    // Set in Redis
    await this.redis.set(fullKey, data, actualTTL);

    log.debug({ key, ttl: actualTTL }, 'Cache set');
  }

  async delete(key: string): Promise<void> {
    const fullKey = this.buildKey(key);
    this.memory.delete(fullKey);
    await this.redis.delete(fullKey);
    log.debug({ key }, 'Cache delete');
  }

  async getOrSet<T>(
    key: string,
    fetchFn: () => Promise<T>,
    ttl?: number
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const data = await fetchFn();
    await this.set(key, data, ttl);
    return data;
  }

  // Generate a cache key from params
  static generateKey(prefix: string, params: Record<string, unknown>): string {
    const sortedParams = Object.keys(params)
      .sort()
      .reduce((acc, key) => {
        acc[key] = params[key];
        return acc;
      }, {} as Record<string, unknown>);

    const hash = createHash('sha256')
      .update(JSON.stringify(sortedParams))
      .digest('hex')
      .slice(0, 16);

    return `${prefix}:${hash}`;
  }

  async shutdown(): Promise<void> {
    await this.redis.disconnect();
    this.memory.clear();
  }
}

// Export singleton instance
export const cache = new Cache();

export default cache;
