/**
 * Lightweight, high-speed security utilities for rate limiting, brute-force protection,
 * prototype-pollution stripping, and XSS/HTML input sanitization.
 * Designed for zero added latency on legitimate campus crowd traffic.
 */

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, { timestamps: number[]; lastSeen: number }>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxBuckets: number;

  constructor(options: { maxRequests: number; windowMs: number; maxBuckets?: number }) {
    this.maxRequests = Math.max(1, options.maxRequests);
    this.windowMs = Math.max(1000, options.windowMs);
    this.maxBuckets = options.maxBuckets ?? 10_000;
  }

  check(key: string, nowMs = Date.now()): RateLimitResult {
    const cleanKey = String(key || 'unknown').slice(0, 160);
    const cutoff = nowMs - this.windowMs;
    let bucket = this.buckets.get(cleanKey);

    if (!bucket) {
      if (this.buckets.size >= this.maxBuckets) {
        this.prune(cutoff);
      }
      bucket = { timestamps: [nowMs], lastSeen: nowMs };
      this.buckets.set(cleanKey, bucket);
      return {
        allowed: true,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSec: 0,
      };
    }

    // Prune expired timestamps from the front
    let idx = 0;
    while (idx < bucket.timestamps.length && bucket.timestamps[idx] <= cutoff) {
      idx += 1;
    }
    if (idx > 0) {
      bucket.timestamps.splice(0, idx);
    }
    bucket.lastSeen = nowMs;

    if (bucket.timestamps.length >= this.maxRequests) {
      const oldest = bucket.timestamps[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - nowMs);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
      };
    }

    bucket.timestamps.push(nowMs);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - bucket.timestamps.length),
      retryAfterSec: 0,
    };
  }

  private prune(cutoff: number): void {
    for (const [k, b] of this.buckets.entries()) {
      if (b.lastSeen <= cutoff) {
        this.buckets.delete(k);
      }
    }
    // If still full, evict oldest entries
    if (this.buckets.size >= this.maxBuckets) {
      const toRemove = Math.ceil(this.maxBuckets * 0.2);
      let removed = 0;
      for (const k of this.buckets.keys()) {
        this.buckets.delete(k);
        removed += 1;
        if (removed >= toRemove) break;
      }
    }
  }
}

export interface LoginLockStatus {
  blocked: boolean;
  retryAfterSec: number;
  failures: number;
}

/**
 * Progressive brute-force protection tracking both IP and account identifier.
 * Locks out for `lockoutMs` (default 15 minutes) after `maxFailures` (default 5) failed attempts.
 */
export class LoginAttemptGuard {
  private records = new Map<
    string,
    { failures: number; lockedUntil: number; lastAttemptAt: number }
  >();
  private readonly maxFailures: number;
  private readonly lockoutMs: number;
  private readonly windowMs: number;

  constructor(options?: { maxFailures?: number; lockoutMs?: number; windowMs?: number }) {
    this.maxFailures = Math.max(1, options?.maxFailures ?? 5);
    this.lockoutMs = Math.max(5_000, options?.lockoutMs ?? 15 * 60 * 1000);
    this.windowMs = Math.max(60_000, options?.windowMs ?? 15 * 60 * 1000);
  }

  private keysFor(ip: string, account?: string): string[] {
    const keys: string[] = [];
    const cleanIp = String(ip || '').trim().toLowerCase();
    if (cleanIp && cleanIp !== 'unknown') {
      keys.push(`ip:${cleanIp.slice(0, 80)}`);
    }
    const cleanAcc = String(account || '').trim().toLowerCase();
    if (cleanAcc) {
      keys.push(`acct:${cleanAcc.slice(0, 160)}`);
    }
    return keys.length > 0 ? keys : ['ip:unknown'];
  }

  check(ip: string, account?: string, nowMs = Date.now()): LoginLockStatus {
    let maxFail = 0;
    let maxLockUntil = 0;
    for (const k of this.keysFor(ip, account)) {
      const rec = this.records.get(k);
      if (!rec) continue;
      if (rec.lockedUntil > nowMs) {
        maxLockUntil = Math.max(maxLockUntil, rec.lockedUntil);
        maxFail = Math.max(maxFail, rec.failures);
      } else if (nowMs - rec.lastAttemptAt > this.windowMs) {
        this.records.delete(k);
      } else {
        maxFail = Math.max(maxFail, rec.failures);
      }
    }
    if (maxLockUntil > nowMs) {
      return {
        blocked: true,
        retryAfterSec: Math.ceil((maxLockUntil - nowMs) / 1000),
        failures: maxFail,
      };
    }
    return { blocked: false, retryAfterSec: 0, failures: maxFail };
  }

  recordFailure(ip: string, account?: string, nowMs = Date.now()): LoginLockStatus {
    let worst: LoginLockStatus = { blocked: false, retryAfterSec: 0, failures: 0 };
    for (const k of this.keysFor(ip, account)) {
      const existing = this.records.get(k);
      const isStale = !existing || nowMs - existing.lastAttemptAt > this.windowMs;
      const nextFailures = isStale ? 1 : existing.failures + 1;
      let lockedUntil = existing && !isStale ? existing.lockedUntil : 0;
      if (nextFailures >= this.maxFailures) {
        // Progressive exponential backoff starting at lockoutMs (15m, 30m, 60m cap)
        const multiplier = Math.min(4, Math.pow(2, nextFailures - this.maxFailures));
        lockedUntil = Math.max(lockedUntil, nowMs + this.lockoutMs * multiplier);
      }
      this.records.set(k, {
        failures: nextFailures,
        lockedUntil,
        lastAttemptAt: nowMs,
      });
      if (lockedUntil > nowMs) {
        worst = {
          blocked: true,
          retryAfterSec: Math.max(worst.retryAfterSec, Math.ceil((lockedUntil - nowMs) / 1000)),
          failures: Math.max(worst.failures, nextFailures),
        };
      } else {
        worst.failures = Math.max(worst.failures, nextFailures);
      }
    }
    return worst;
  }

  recordSuccess(ip: string, account?: string): void {
    for (const k of this.keysFor(ip, account)) {
      this.records.delete(k);
    }
  }
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively strips prototype-pollution keys (`__proto__`, `constructor`, `prototype`)
 * from untrusted JSON payloads without mutating primitives.
 */
export function stripDangerousKeys<T>(input: T, depth = 0): T {
  if (depth > 16 || input === null || typeof input !== 'object') {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => stripDangerousKeys(item, depth + 1)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(k)) continue;
    out[k] = stripDangerousKeys(v, depth + 1);
  }
  return out as T;
}

/**
 * Sanitizes untrusted plain-text user inputs against XSS/HTML injection and control chars
 * while preserving normal punctuation, Unicode names, emails, and registration numbers.
 */
export function sanitizeUntrustedText(raw: unknown, maxLen = 2000): string {
  if (raw === undefined || raw === null) return '';
  let text = String(raw);
  // Strip null bytes & non-printable control chars (except \n and \t)
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  // Strip <script>...</script> blocks and HTML tags
  text = text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  text = text.replace(/<\/?[a-zA-Z][^>]*>/g, '');
  // Neutralize javascript:/vbscript:/data:text/html URI schemes
  text = text.replace(/\b(?:javascript|vbscript)\s*:/gi, '');
  text = text.replace(/\bdata\s*:\s*text\/html/gi, '');
  return text.trim().slice(0, maxLen);
}
