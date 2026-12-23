import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AdminAccount, AdminService } from '../../../services/admin';
import { ObCard } from '../../../ui/card/card';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { ObEmpty, ObLoading } from '../../../ui/state/state';
import { ObPageHeader } from '../../../ui/page-header/page-header';
import { ToastService } from '../../../ui/toast/toast';

/**
 * Who may enter the console. An added account still needs its own two-step
 * verification before it can get in; the list says which ones have it.
 * The MANAGE_OWNER_USER_ID account is always an admin and is not removable here.
 */
@Component({
  selector: 'app-admin-admins',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, ObCard, ObEmpty, ObLoading, ObPageHeader],
  templateUrl: './admin-admins.html',
  styleUrl: './admin-admins.scss',
})
export class AdminAdmins implements OnInit {
  private admin = inject(AdminService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  protected accounts = signal<AdminAccount[]>([]);
  protected loading = signal(true);
  protected failed = signal(false);
  protected busy = signal(false);
  protected email = '';

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.admin
      .admins()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (accounts) => {
          this.accounts.set(accounts);
          this.loading.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }

  protected add(): void {
    const email = this.email.trim();
    if (this.busy()) return;
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) {
      this.toast.warning('請輸入要加入的帳號 Email');
      return;
    }
    this.busy.set(true);
    this.admin
      .addAdmin(email)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (account) => {
          this.busy.set(false);
          this.email = '';
          this.accounts.update((list) => [...list, account]);
          this.toast.success(
            account.has_mfa
              ? `已加入 ${account.email ?? email}`
              : `已加入 ${account.email ?? email}，對方開啟兩步驟驗證後才能進後台`,
          );
        },
        error: () => this.busy.set(false),
      });
  }

  protected async remove(account: AdminAccount): Promise<void> {
    if (this.busy() || account.owner || account.is_me) return;
    const accepted = await this.confirm.ask({
      heading: '移除後台權限？',
      body: `${account.email ?? '這個帳號'} 會立刻無法使用後台，已授權的 ChatGPT 來源評審連線也會一併撤銷。`,
      confirmLabel: '移除',
      danger: true,
    });
    if (!accepted || this.destroyRef.destroyed) return;
    this.busy.set(true);
    this.admin
      .removeAdmin(account.user_id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.accounts.update((list) => list.filter((a) => a.user_id !== account.user_id));
          this.toast.success('已移除後台權限');
        },
        error: () => this.busy.set(false),
      });
  }
}
