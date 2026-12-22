import { describe, expect, it } from 'vitest';
import { authClientOptions, signInMessage } from './auth';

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

