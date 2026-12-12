import { HttpException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataStoreService } from '../db/datastore.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { LoginRateLimiter } from './login-rate-limiter';

const originalSecret = process.env.JWT_SECRET;
const originalSeedPassword = process.env.SEED_DEFAULT_PASSWORD;

afterEach(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
  if (originalSeedPassword === undefined) delete process.env.SEED_DEFAULT_PASSWORD;
  else process.env.SEED_DEFAULT_PASSWORD = originalSeedPassword;
  vi.restoreAllMocks();
});

describe('AuthService configuration', () => {
  it('requires a JWT secret of at least 32 characters', () => {
    delete process.env.JWT_SECRET;
    expect(() => new AuthService(new DataStoreService())).toThrow(/JWT_SECRET must be set/);

    process.env.JWT_SECRET = 'too-short';
    expect(() => new AuthService(new DataStoreService())).toThrow(/at least 32 characters/);
  });

  it('accepts a configured JWT secret', () => {
    process.env.JWT_SECRET = 'a-secure-test-jwt-secret-with-32-chars';
    expect(() => new AuthService(new DataStoreService())).not.toThrow();
  });
});

describe('Auth security, cookies, guard & rate limiting', () => {
  it('verifies valid HS256 tokens, rejects tampered tokens, and surfaces DB errors instead of 401', async () => {
    process.env.DATABASE_URL = ':memory:';
    process.env.JWT_SECRET = 'a-secure-test-jwt-secret-with-32-chars';
    process.env.SEED_DEFAULT_PASSWORD = 'test-only-seed-password';

    const db = new DataStoreService();
    await db.onModuleInit();
    try {
      const auth = new AuthService(db);
      const loginRes = await auth.login('operador', 'test-only-seed-password');
      expect(loginRes.user.username).toBe('operador');

      const verified = await auth.verifyToken(loginRes.accessToken);
      expect(verified.username).toBe('operador');

      await expect(auth.verifyToken(`${loginRes.accessToken}tampered`)).rejects.toThrow(
        UnauthorizedException,
      );

      vi.spyOn(db, 'findUserById').mockRejectedValueOnce(new Error('DB connection lost'));
      await expect(auth.verifyToken(loginRes.accessToken)).rejects.toThrow('DB connection lost');
    } finally {
      await db.onModuleDestroy();
    }
  });

  it('JwtAuthGuard accepts Bearer token or pisa_session cookie and rejects missing credentials', async () => {
    process.env.DATABASE_URL = ':memory:';
    process.env.JWT_SECRET = 'a-secure-test-jwt-secret-with-32-chars';
    process.env.SEED_DEFAULT_PASSWORD = 'test-only-seed-password';

    const db = new DataStoreService();
    await db.onModuleInit();
    try {
      const auth = new AuthService(db);
      const guard = new JwtAuthGuard(auth);
      const { accessToken } = await auth.login('operador', 'test-only-seed-password');

      const cookieReq: any = { headers: { cookie: `other=1; pisa_session=${accessToken}` } };
      await expect(
        guard.canActivate({ switchToHttp: () => ({ getRequest: () => cookieReq }) } as ExecutionContext),
      ).resolves.toBe(true);
      expect(cookieReq.user.username).toBe('operador');

      const bearerReq: any = { headers: { authorization: `Bearer ${accessToken}` } };
      await expect(
        guard.canActivate({ switchToHttp: () => ({ getRequest: () => bearerReq }) } as ExecutionContext),
      ).resolves.toBe(true);

      const emptyReq: any = { headers: {} };
      await expect(
        guard.canActivate({ switchToHttp: () => ({ getRequest: () => emptyReq }) } as ExecutionContext),
      ).rejects.toThrow(UnauthorizedException);
    } finally {
      await db.onModuleDestroy();
    }
  });

  it('AuthController sets HttpOnly cookie on login, clears on logout, and enforces rate limit after 5 failures', async () => {
    process.env.DATABASE_URL = ':memory:';
    process.env.JWT_SECRET = 'a-secure-test-jwt-secret-with-32-chars';
    process.env.SEED_DEFAULT_PASSWORD = 'test-only-seed-password';

    const db = new DataStoreService();
    await db.onModuleInit();
    try {
      const auth = new AuthService(db);
      const limiter = new LoginRateLimiter();
      const controller = new AuthController(auth, limiter);

      const res = { setHeader: vi.fn() } as unknown as Response;
      const req = { ip: '10.0.0.5', headers: {} } as unknown as Request;

      for (let i = 0; i < 5; i++) {
        await expect(
          controller.login({ username: 'operador', password: 'wrong-password' }, req, res),
        ).rejects.toThrow(UnauthorizedException);
      }

      await expect(
        controller.login({ username: 'operador', password: 'test-only-seed-password' }, req, res),
      ).rejects.toThrow(HttpException);

      // Otra cuenta desde otra IP sí puede autenticar y recibe cookie HttpOnly
      const otherReq = { ip: '10.0.0.6', headers: { 'x-forwarded-proto': 'https' } } as unknown as Request;
      const ok = await controller.login(
        { username: 'texcoco', password: 'test-only-seed-password' },
        otherReq,
        res,
      );
      expect(ok.user.username).toBe('texcoco');
      expect(res.setHeader).toHaveBeenCalledWith(
        'Set-Cookie',
        expect.stringMatching(/^pisa_session=.*; HttpOnly; SameSite=Lax; Path=\/; Max-Age=43200; Secure$/),
      );

      controller.logout(otherReq, res);
      expect(res.setHeader).toHaveBeenLastCalledWith(
        'Set-Cookie',
        'pisa_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Secure',
      );
    } finally {
      await db.onModuleDestroy();
    }
  });

  it('LoginRateLimiter blocks IP after 30 failures across usernames', () => {
    const limiter = new LoginRateLimiter();
    for (let i = 0; i < 30; i++) {
      limiter.recordFailure('10.0.0.99', `user${i}`, 1000);
    }
    expect(() => limiter.assertAllowed('10.0.0.99', 'fresh_user', 1000)).toThrow(HttpException);
  });
});
