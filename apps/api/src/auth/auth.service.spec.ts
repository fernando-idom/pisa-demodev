import { afterEach, describe, expect, it } from 'vitest';
import { DataStoreService } from '../db/datastore.service';
import { AuthService } from './auth.service';

const originalSecret = process.env.JWT_SECRET;

afterEach(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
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
