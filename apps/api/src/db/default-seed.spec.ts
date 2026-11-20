import { afterEach, describe, expect, it } from 'vitest';
import { getDefaultUsers } from './default-seed';

const originalPassword = process.env.SEED_DEFAULT_PASSWORD;

afterEach(() => {
  if (originalPassword === undefined) delete process.env.SEED_DEFAULT_PASSWORD;
  else process.env.SEED_DEFAULT_PASSWORD = originalPassword;
});

describe('getDefaultUsers', () => {
  it('requires a configured password of at least 12 characters', () => {
    delete process.env.SEED_DEFAULT_PASSWORD;
    expect(() => getDefaultUsers()).toThrow(/SEED_DEFAULT_PASSWORD must be set/);

    process.env.SEED_DEFAULT_PASSWORD = 'too-short';
    expect(() => getDefaultUsers()).toThrow(/at least 12 characters/);
  });

  it('applies the configured password to the initial accounts', () => {
    process.env.SEED_DEFAULT_PASSWORD = 'a-secure-test-password';
    expect(getDefaultUsers()).toEqual([
      { username: 'operador', name: 'Laura Méndez (PiSA Texcoco)', password: 'a-secure-test-password' },
      { username: 'texcoco', name: 'Carlos Contreras (PiSA Texcoco)', password: 'a-secure-test-password' },
    ]);
  });
});
