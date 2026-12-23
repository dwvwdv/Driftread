import { Injectable, signal } from '@angular/core';
import { GoTrueClient, GoTrueClientOptions, Session } from '@supabase/auth-js';
import { runtimeSupabaseConfig } from './runtime-config';

/**
 * Options equal to what `createClient()` from `@supabase/supabase-js` passed to
 * its auth client: same endpoint, headers and storage key, so sessions that the
 * full client persisted keep working. The frontend only ever used `auth`, and
 * the full client also bundled realtime, storage, PostgREST and functions.
 */
export function authClientOptions(supabaseUrl: string, supabaseKey: string): GoTrueClientOptions {
  const trimmed = supabaseUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) throw new Error('Invalid supabaseUrl: Must be a valid HTTP or HTTPS URL.');
  const base = new URL(trimmed.endsWith('/') ? trimmed : `${trimmed}/`);
  return {
    url: new URL('auth/v1', base).href,
    headers: { Authorization: `Bearer ${supabaseKey}`, apikey: supabaseKey },
    storageKey: `sb-${base.hostname.split('.')[0]}-auth-token`,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    flowType: 'implicit',
  };
}

/** What a just-enrolled authenticator shows: a QR code and the same key as text. */
export interface TotpEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
}

export interface TotpFactor {
  id: string;
  createdAt: string;
}

/** The API's answer when an account with two-step verification sends a password-only session. */
export const MFA_REQUIRED_DETAIL = '這個帳號已開啟兩步驟驗證，請先完成驗證';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private client: GoTrueClient | null = null;
  session = signal<Session | null>(null);
  /**
   * The signed-in account has two-step verification on and this session has
   * not used it yet. The API refuses such a session (see backend auth.py), so
   * the app asks for the code before anything else.
   */
  mfaRequired = signal(false);
  ready: Promise<void> = Promise.resolve();

  constructor() {
    const { supabaseUrl, supabaseAnonKey } = runtimeSupabaseConfig();
    if (supabaseUrl && supabaseAnonKey) {
      this.client = new GoTrueClient(authClientOptions(supabaseUrl, supabaseAnonKey));
      this.ready = this.client.getSession().then(async ({ data }) => {
        this.session.set(data.session);
        if (data.session) await this.checkMfa();
      });
      this.client.onAuthStateChange((_e, session) => {
        this.session.set(session);
        if (!session) this.mfaRequired.set(false);
      });
    }
  }

  /** Re-reads whether this session still owes a second factor. */
  async checkMfa(): Promise<boolean> {
    if (!this.client) return false;
    try {
      const { data, error } = await this.client.mfa.getAuthenticatorAssuranceLevel();
      const required = !error && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
      this.mfaRequired.set(required);
      return required;
    } catch {
      return this.mfaRequired();
    }
  }

  /** Verified authenticator-app factors of the signed-in account. */
  async totpFactors(): Promise<TotpFactor[]> {
    if (!this.client) return [];
    const { data, error } = await this.client.mfa.listFactors();
    if (error) throw new Error(mfaMessage(error));
    return data.totp.map((factor) => ({ id: factor.id, createdAt: factor.created_at }));
  }

  /** Checks a code from the authenticator app and upgrades this session. */
  async verifyTotp(code: string): Promise<{ error: string | null }> {
    if (!this.client) return { error: '登入服務尚未設定' };
    if (!/^[0-9]{6}$/.test(code)) return { error: '請輸入 6 位數驗證碼' };
    try {
      const factors = await this.totpFactors();
      if (!factors.length) return { error: '這個帳號沒有可用的驗證器' };
      const { error } = await this.client.mfa.challengeAndVerify({ factorId: factors[0].id, code });
      if (error) return { error: mfaMessage(error) };
      await this.refreshSessionSignal();
      this.mfaRequired.set(false);
      return { error: null };
    } catch (error) {
      return { error: error instanceof Error ? error.message : '驗證失敗，請稍後再試' };
    }
  }

  /**
   * Starts adding an authenticator app. Unfinished earlier attempts are removed
   * first: Supabase keeps them as unverified factors, and they would otherwise
   * pile up every time someone opens the setup and leaves.
   */
  async enrollTotp(): Promise<TotpEnrollment> {
    if (!this.client) throw new Error('登入服務尚未設定');
    const listed = await this.client.mfa.listFactors();
    if (listed.error) throw new Error(mfaMessage(listed.error));
    for (const factor of listed.data.all) {
      if (factor.factor_type === 'totp' && factor.status === 'unverified') {
        await this.client.mfa.unenroll({ factorId: factor.id });
      }
    }
    const { data, error } = await this.client.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'Driftread',
      issuer: 'Driftread',
    });
    if (error) throw new Error(mfaMessage(error));
    return {
      factorId: data.id,
      qrCode: totpQrSource(data.totp.qr_code),
      secret: data.totp.secret,
    };
  }

  /** Finishes adding an authenticator app with its first code. */
  async confirmTotp(factorId: string, code: string): Promise<{ error: string | null }> {
    if (!this.client) return { error: '登入服務尚未設定' };
    if (!/^[0-9]{6}$/.test(code)) return { error: '請輸入 6 位數驗證碼' };
    try {
      const { error } = await this.client.mfa.challengeAndVerify({ factorId, code });
      if (error) return { error: mfaMessage(error) };
      await this.refreshSessionSignal();
      this.mfaRequired.set(false);
      return { error: null };
    } catch {
      return { error: '驗證失敗，請稍後再試' };
    }
  }

  /** Turns two-step verification off. Supabase requires a verified (aal2) session. */
  async removeTotp(factorId: string): Promise<{ error: string | null }> {
    if (!this.client) return { error: '登入服務尚未設定' };
    try {
      const { error } = await this.client.mfa.unenroll({ factorId });
      if (error) return { error: mfaMessage(error) };
      // The old token still says aal2; a refresh makes the session match.
      await this.client.refreshSession();
      await this.refreshSessionSignal();
      return { error: null };
    } catch {
      return { error: '關閉失敗，請稍後再試' };
    }
  }

  private async refreshSessionSignal(): Promise<void> {
    if (!this.client) return;
    const { data } = await this.client.getSession();
    this.session.set(data.session);
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  /**
   * The session with a usable access token. getSession() refreshes an expired
   * token first; the signal can still hold the expired one right after a
   * resume or reconnect, before Supabase's own refresh emits TOKEN_REFRESHED.
   */
  async currentSession(): Promise<Session | null> {
    if (!this.client) return this.session();
    try {
      const { data } = await this.client.getSession();
      return data.session;
    } catch {
      return this.session();
    }
  }

  get accessToken(): string | null {
    return this.session()?.access_token ?? null;
  }

  get userEmail(): string | null {
    return this.session()?.user?.email ?? null;
  }

  /**
   * Password sign-in. `mfaRequired` means the password was right and the
   * account also wants a code from its authenticator app (verifyTotp).
   */
  async signIn(
    email: string,
    password: string,
  ): Promise<{ error: string | null; mfaRequired?: boolean }> {
    if (!this.client) return { error: '登入服務尚未設定' };
    try {
      const { data, error } = await this.client.signInWithPassword({ email, password });
      if (error) return { error: signInMessage(error) };
      this.session.set(data.session);
      const mfaRequired = await this.checkMfa();
      return { error: null, mfaRequired };
    } catch {
      return { error: '登入服務暫時無法使用，請稍後再試' };
    }
  }

  async signOut(): Promise<void> {
    await this.client?.signOut();
  }
}

/**
 * Supabase Auth's `message` is English ("Invalid login credentials"); its
 * `code` is stable, so the cases a reader can hit are said in their language.
 * A wrong email and a wrong password stay one message, as Supabase intends.
 */
export function signInMessage(error: { code?: string; status?: number; message?: string }): string {
  switch (error.code) {
    case 'invalid_credentials':
      return 'Email 或密碼不正確';
    case 'email_not_confirmed':
      return '這個帳號的 Email 尚未驗證';
    case 'user_banned':
      return '這個帳號目前無法登入';
    case 'over_request_rate_limit':
      return '嘗試次數太多，請稍後再試';
    case 'validation_failed':
    case 'email_address_invalid':
      return '請確認 Email 與密碼的格式';
  }
  if (error.status === 429) return '嘗試次數太多，請稍後再試';
  return '登入失敗，請稍後再試';
}

/** Supabase returns the QR code as SVG text or as a data URL depending on version. */
export function totpQrSource(qrCode: string): string {
  return qrCode.startsWith('data:')
    ? qrCode
    : `data:image/svg+xml;utf-8,${encodeURIComponent(qrCode)}`;
}

/** MFA errors in the reader's language; codes from Supabase Auth's error list. */
export function mfaMessage(error: { code?: string; status?: number; message?: string }): string {
  switch (error.code) {
    case 'mfa_verification_failed':
      return '驗證碼不正確，請確認手機時間正確後再試';
    case 'mfa_challenge_expired':
      return '驗證已逾時，請重新輸入';
    case 'mfa_factor_not_found':
      return '找不到這個驗證器，請重新整理後再試';
    case 'insufficient_aal':
      return '請先用驗證器完成這次登入的兩步驟驗證';
    case 'mfa_totp_enroll_not_enabled':
    case 'mfa_totp_verify_not_enabled':
      return '這個部署沒有開啟驗證器 App 的兩步驟驗證';
    case 'too_many_enrolled_mfa_factors':
      return '驗證器數量已達上限';
    case 'over_request_rate_limit':
      return '嘗試次數太多，請稍後再試';
  }
  if (error.status === 429) return '嘗試次數太多，請稍後再試';
  return '兩步驟驗證失敗，請稍後再試';
}
