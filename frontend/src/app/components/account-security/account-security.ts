import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService, TotpEnrollment, TotpFactor } from '../../services/auth';
import { ObCard } from '../../ui/card/card';
import { ConfirmService } from '../../ui/confirm/confirm';
import { ObEmpty, ObError, ObLoading } from '../../ui/state/state';
import { ObPageHeader } from '../../ui/page-header/page-header';
import { ToastService } from '../../ui/toast/toast';

/**
 * Two-step verification for the signed-in account: an authenticator app
 * (TOTP) through Supabase Auth MFA. Once on, every sign-in asks for a code and
 * the API refuses sessions that skipped it (backend auth.py).
 *
 * The setup key is shown once, on screen only; it is never stored or logged.
 */
@Component({
  selector: 'app-account-security',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, RouterLink, ObCard, ObEmpty, ObError, ObLoading, ObPageHeader],
  templateUrl: './account-security.html',
  styleUrl: './account-security.scss',
})
export class AccountSecurity {
  protected auth = inject(AuthService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  protected factors = signal<TotpFactor[]>([]);
  protected loading = signal(true);
  protected loadError = signal('');
  protected busy = signal(false);
  protected error = signal('');
  protected enrollment = signal<TotpEnrollment | null>(null);
  protected code = '';
  private loadedFor: string | null = null;

  constructor() {
    // Reload when the account changes (sign-in, sign-out, switch).
    effect(() => {
      const user = this.auth.session()?.user?.id ?? null;
      const owes = this.auth.mfaRequired();
      if (!user || owes) {
        this.loadedFor = null;
        return;
      }
      if (user !== this.loadedFor) {
        this.loadedFor = user;
        void this.load();
      }
    });
    this.destroyRef.onDestroy(() => {
      this.code = '';
      this.enrollment.set(null);
    });
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const factors = await this.auth.totpFactors();
      if (this.destroyRef.destroyed) return;
      this.factors.set(factors);
    } catch (error) {
      if (this.destroyRef.destroyed) return;
      this.loadError.set(error instanceof Error ? error.message : '無法讀取兩步驟驗證狀態');
    } finally {
      if (!this.destroyRef.destroyed) this.loading.set(false);
    }
  }

  protected async start(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const enrollment = await this.auth.enrollTotp();
      if (this.destroyRef.destroyed) return;
      this.code = '';
      this.enrollment.set(enrollment);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : '無法開始設定，請稍後再試');
    } finally {
      this.busy.set(false);
    }
  }

  protected async confirmSetup(): Promise<void> {
    const enrollment = this.enrollment();
    if (!enrollment || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const result = await this.auth.confirmTotp(enrollment.factorId, this.code.trim());
    this.busy.set(false);
    if (this.destroyRef.destroyed) return;
    if (result.error) {
      this.error.set(result.error);
      return;
    }
    this.code = '';
    this.enrollment.set(null);
    this.toast.success('已開啟兩步驟驗證，之後登入都需要輸入驗證碼');
    await this.load();
  }

  /** Leaves the setup; the unverified factor is removed the next time setup starts. */
  protected cancelSetup(): void {
    if (this.busy()) return;
    this.code = '';
    this.error.set('');
    this.enrollment.set(null);
  }

  protected async remove(factor: TotpFactor): Promise<void> {
    if (this.busy()) return;
    const accepted = await this.confirm.ask({
      heading: '關閉兩步驟驗證？',
      body: '關閉後只要密碼就能登入這個帳號。之後可以隨時再開啟。',
      confirmLabel: '關閉',
      danger: true,
    });
    if (!accepted || this.destroyRef.destroyed) return;
    this.busy.set(true);
    this.error.set('');
    const result = await this.auth.removeTotp(factor.id);
    this.busy.set(false);
    if (this.destroyRef.destroyed) return;
    if (result.error) {
      this.error.set(result.error);
      return;
    }
    this.toast.success('已關閉兩步驟驗證');
    await this.load();
  }
}
