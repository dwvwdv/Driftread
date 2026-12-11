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

@Injectable({ providedIn: 'root' })
export class AuthService {
  private client: GoTrueClient | null = null;
  session = signal<Session | null>(null);
  ready: Promise<void> = Promise.resolve();

  constructor() {
    const { supabaseUrl, supabaseAnonKey } = runtimeSupabaseConfig();
    if (supabaseUrl && supabaseAnonKey) {
      this.client = new GoTrueClient(authClientOptions(supabaseUrl, supabaseAnonKey));
      this.ready = this.client.getSession().then(({ data }) => {
        this.session.set(data.session);
      });
      this.client.onAuthStateChange((_e, session) => this.session.set(session));
    }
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

  async signIn(email: string, password: string): Promise<{ error: string | null }> {
    if (!this.client) return { error: 'Auth not configured' };
    try {
      const { data, error } = await this.client.signInWithPassword({ email, password });
      if (!error) this.session.set(data.session);
      return { error: error?.message ?? null };
    } catch {
      return { error: '登入服務暫時無法使用，請稍後再試' };
    }
  }

  async signOut(): Promise<void> {
    await this.client?.signOut();
  }
}
