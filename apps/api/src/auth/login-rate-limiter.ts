import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

interface Bucket {
  count: number;
  resetAt: number;
}

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ACCOUNT_FAILURES = 5;
const MAX_IP_FAILURES = 30;
const MAX_ENTRIES = 5000;

/**
 * Limitador simple de intentos fallidos de inicio de sesión por IP y cuenta.
 * shortcut: rate limiter en memoria por instancia; migrar a Redis o Cloud Armor si escala horizontalmente.
 */
@Injectable()
export class LoginRateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  private keysFor(ip: string, username: string): { ipKey: string; accountKey: string } {
    const cleanIp = ip.trim() || 'unknown';
    const cleanUser = username.trim().toLowerCase();
    return {
      ipKey: `ip:${cleanIp}`,
      accountKey: `acct:${cleanIp}:${cleanUser}`,
    };
  }

  private getActive(key: string, now: number): Bucket | null {
    const entry = this.buckets.get(key);
    if (!entry) return null;
    if (entry.resetAt <= now) {
      this.buckets.delete(key);
      return null;
    }
    return entry;
  }

  private increment(key: string, now: number): void {
    const existing = this.getActive(key, now);
    if (existing) {
      existing.count += 1;
      return;
    }
    if (this.buckets.size >= MAX_ENTRIES) {
      for (const [k, v] of this.buckets) {
        if (v.resetAt <= now) this.buckets.delete(k);
      }
      if (this.buckets.size >= MAX_ENTRIES) {
        const oldest = this.buckets.keys().next().value;
        if (oldest !== undefined) this.buckets.delete(oldest);
      }
    }
    this.buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
  }

  assertAllowed(ip: string, username: string, now = Date.now()): void {
    const { ipKey, accountKey } = this.keysFor(ip, username);
    const ipBucket = this.getActive(ipKey, now);
    const accountBucket = this.getActive(accountKey, now);
    if (
      (ipBucket && ipBucket.count >= MAX_IP_FAILURES) ||
      (accountBucket && accountBucket.count >= MAX_ACCOUNT_FAILURES)
    ) {
      throw new HttpException(
        'Demasiados intentos de inicio de sesión. Intenta de nuevo en unos minutos.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordFailure(ip: string, username: string, now = Date.now()): void {
    const { ipKey, accountKey } = this.keysFor(ip, username);
    this.increment(ipKey, now);
    this.increment(accountKey, now);
  }

  recordSuccess(ip: string, username: string): void {
    const { accountKey } = this.keysFor(ip, username);
    this.buckets.delete(accountKey);
  }
}
