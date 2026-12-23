import { describe, expect, it } from 'vitest';
import { authClientOptions, mfaMessage, signInMessage, totpQrSource } from './auth';

describe('authClientOptions', () => {
  it('matches the endpoint, headers and storage key supabase-js used', () => {
    const options = authClientOptions('https://abcd1234.supabase.co', 'anon-key');
    expect(options.url).toBe('https://abcd1234.supabase.co/auth/v1');
    expect(options.headers).toEqual({ Authorization: 'Bearer anon-key', apikey: 'anon-key' });
    expect(options.storageKey).toBe('sb-abcd1234-auth-token');
    expect(options.persistSession).toBe(true);
    expect(options.autoRefreshToken).toBe(true);
    expect(options.detectSessionInUrl).toBe(true);
    expect(options.flowType).toBe('implicit');
  });

  it('keeps a path prefix and tolerates a trailing slash or spaces', () => {
    expect(authClientOptions(' http://localhost:8000/ ', 'k').url).toBe('http://localhost:8000/auth/v1');
    expect(authClientOptions('https://db.example.com/supabase', 'k').url).toBe(
      'https://db.example.com/supabase/auth/v1',
    );
    expect(authClientOptions('http://localhost:8000', 'k').storageKey).toBe('sb-localhost-auth-token');
  });

  it('rejects a URL that is not http or https', () => {
    expect(() => authClientOptions('ftp://example.com', 'k')).toThrow(/HTTP or HTTPS/);
  });
});

describe('signInMessage', () => {
  it('says the failures a reader can hit in their language', () => {
    expect(signInMessage({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe('Email 或密碼不正確');
    expect(signInMessage({ code: 'email_not_confirmed' })).toBe('這個帳號的 Email 尚未驗證');
    expect(signInMessage({ status: 429, message: 'Request rate limit reached' })).toBe('嘗試次數太多，請稍後再試');
    expect(signInMessage({ message: 'Something internal' })).toBe('登入失敗，請稍後再試');
  });
});

describe('two-step verification helpers', () => {
  it('turns raw SVG into an image source and keeps a data URL as it is', () => {
    expect(totpQrSource('<svg xmlns="http://www.w3.org/2000/svg"></svg>')).toBe(
      'data:image/svg+xml;utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3C%2Fsvg%3E',
    );
    expect(totpQrSource('data:image/svg+xml;utf-8,<svg/>')).toBe('data:image/svg+xml;utf-8,<svg/>');
  });

  it('says MFA failures in the reader language', () => {
    expect(mfaMessage({ code: 'mfa_verification_failed' })).toContain('驗證碼不正確');
    expect(mfaMessage({ code: 'insufficient_aal' })).toContain('兩步驟驗證');
    expect(mfaMessage({ status: 429 })).toBe('嘗試次數太多，請稍後再試');
    expect(mfaMessage({ message: 'internal' })).toBe('兩步驟驗證失敗，請稍後再試');
  });
});
