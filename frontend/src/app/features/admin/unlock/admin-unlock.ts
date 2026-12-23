import { ChangeDetectionStrategy, Component, inject, OnDestroy, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../services/auth';
import { ManageSessionService } from '../../../services/manage-session';
import { apiMessage } from '../../../shared/http-errors';
import { ObIcon } from '../../../ui/icon/icon';

/**
 * Entering the console: an admin account, then a fresh code from that account's
 * own authenticator app (Supabase TOTP). Reached from the reader-facing account
 * menu, so an already signed-in admin skips straight to the code.
 *
 * Steps:
 *  - password: nobody signed in yet
 *  - code: signed in; a code is needed even for a session that verified earlier,
 *    because the server only opens the console for a code from the last 5 minutes
 *  - setup: an admin account without two-step verification; the console stays shut
 *  - denied: the signed-in account has no console access
 */
@Component({
  selector: 'app-admin-unlock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, ObIcon],
  templateUrl: './admin-unlock.html',
  styleUrl: './admin-unlock.scss',
})
export class AdminUnlock implements OnDestroy {
  protected auth = inject(AuthService);
  private sessions = inject(ManageSessionService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  protected email = '';
  protected password = '';
  protected code = '';
  protected error = signal('');
  protected busy = signal(false);
  protected step = signal<'loading' | 'password' | 'code' | 'setup' | 'denied'>('loading');
  private destroyed = false;

  constructor() {
    void this.auth.ready.then(() => this.decide());
  }

  /** Picks the step for whoever is signed in now. */
  private async decide(): Promise<void> {
    if (this.destroyed) return;
    if (!this.auth.session()) {
      this.step.set('password');
      return;
    }
    // A session that still owes the code cannot ask the API anything yet.
    if (this.auth.mfaRequired()) {
      this.step.set('code');
      return;
    }
    this.busy.set(true);
    try {
      if (!(await this.sessions.access())) {
        if (!this.destroyed) this.step.set('denied');
        return;
      }
      const factors = await this.auth.totpFactors();
      if (this.destroyed) return;
      this.step.set(factors.length ? 'code' : 'setup');
    } catch (error) {
      if (this.destroyed) return;
      this.error.set(apiMessage(error, '無法確認後台權限'));
      this.step.set('password');
    } finally {
      this.busy.set(false);
    }
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.error.set('');
    if (this.step() === 'password') {
      if (!this.email || !this.password) {
        this.error.set('請輸入 Email 與密碼');
        return;
      }
      this.busy.set(true);
      this.sessions.clear();
      const result = await this.auth.signIn(this.email.trim(), this.password);
      this.password = '';
      this.busy.set(false);
      if (this.destroyed) return;
      if (result.error) {
        this.error.set(result.error);
        return;
      }
      await this.decide();
      return;
    }
    if (this.step() !== 'code') return;
    this.busy.set(true);
    try {
      const verified = await this.auth.verifyTotp(this.code.trim());
      if (this.destroyed) return;
      if (verified.error) {
        this.error.set(verified.error);
        return;
      }
      this.code = '';
      if (!(await this.sessions.access())) {
        if (!this.destroyed) this.step.set('denied');
        return;
      }
      await this.sessions.elevate();
      if (this.destroyed) return;
      await this.router.navigateByUrl(this.destination());
    } catch (error) {
      if (!this.destroyed) this.error.set(apiMessage(error, '無法進入後台'));
    } finally {
      this.busy.set(false);
    }
  }

  /** Signs out so a different account can enter the console. */
  protected async useAnotherAccount(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.sessions.clear();
    await this.auth.signOut();
    this.busy.set(false);
    if (this.destroyed) return;
    this.code = '';
    this.error.set('');
    this.step.set('password');
  }

  private destination(): string {
    const redirect = this.route.snapshot.queryParamMap.get('redirect');
    return redirect && /^\/manage(?:\/|$)/.test(redirect) && !redirect.startsWith('/manage/login')
      ? redirect
      : '/manage/dashboard';
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.password = '';
    this.code = '';
  }
}
