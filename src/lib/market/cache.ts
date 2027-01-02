import type { ChartTimeframe } from '@/types/terminal';

interface CacheEntry<T> {
  value: T;
  createdAt: number;
  expiresAt: number;
}

export function getTimeframeTtlMs(tf: ChartTimeframe): number {
  switch (tf) {
    case '1m':
      return 15_000;
    case '5m':
      return 45_000;
    case '15m':
      return 60_000;
    case '1H':
      return 180_000;
    case '4H':
      return 300_000;
    case '1D':
      return 1_800_000;
  }
}

export const WATCHLIST_TTL_MS = 15_000;

export class TTLCache<T> {
  private store = new Map<string, CacheEntry<T>>();
  private maxEntries: number;

  constructor(maxEntries = 100) {
    this.maxEntries = maxEntries;
  }

  get(key: string, now = Date.now()): { value: T; expiresAt: number } | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (now >= entry.expiresAt) return null;
    return { value: entry.value, expiresAt: entry.expiresAt };
  }

  /** Returns entry even if expired, useful as honest delayed fallback when upstream rate-limits */
  getStale(key: string): { value: T; createdAt: number; expiresAt: number } | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    return {
      value: entry.value,
      createdAt: entry.createdAt,
      expiresAt: entry.expiresAt,
    };
  }

  set(key: string, value: T, ttlMs: number, now = Date.now()): number {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    const expiresAt = now + ttlMs;
    this.store.set(key, { value, createdAt: now, expiresAt });
    return expiresAt;
  }

  clear(): void {
    this.store.clear();
  }
}
