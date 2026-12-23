import { DatePipe, DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { AuthService } from '../../services/auth';
import { DigestService, RssLinkStatus } from '../../services/digest';
import { apiMessage } from '../../shared/http-errors';
import { ConfirmService } from '../../ui/confirm/confirm';
import { ObError, ObLoading } from '../../ui/state/state';
import { ToastService } from '../../ui/toast/toast';

/**
 * A private address for subscribing to the personal RSS in any RSS reader,
 * which cannot send an Authorization header. The server keeps only a hash, so
 * the address is shown once, right after it is made; making a new one ends the
 * old one (backend routers/consumption.py, docs/SECURITY.md #46).
 */
@Component({
  selector: 'app-personal-rss-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, ObError, ObLoading],
  templateUrl: './personal-rss-link.html',
  styleUrl: './personal-rss-link.scss',
})
export class PersonalRssLink {
  private auth = inject(AuthService);
  private api = inject(DigestService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private document = inject(DOCUMENT);

  loading = signal(false);
  error = signal('');
  status = signal<RssLinkStatus | null>(null);
  /** Only right after creation; never fetched again. */
  url = signal('');
  busy = signal(false);

  private loadedFor: string | null = null;
  private generation = 0;

  constructor() {
    effect(() => {
      const userId = this.auth.session()?.user?.id ?? null;
      if (userId === this.loadedFor) return;
      this.loadedFor = userId;
      this.generation++;
      this.status.set(null);
      this.url.set('');
      if (userId) this.load();
    });
  }

  load(): void {
    const generation = ++this.generation;
    this.loading.set(true);
    this.error.set('');
    this.api.rssLink().subscribe({
      next: (status) => {
        if (generation !== this.generation) return;
        this.status.set(status);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        if (generation !== this.generation) return;
        this.error.set(apiMessage(e, '無法讀取 RSS 訂閱網址狀態'));
        this.loading.set(false);
      },
    });
  }

  async create(): Promise<void> {
    if (this.busy()) return;
    if (this.status()?.exists) {
      const ok = await this.confirm.ask({
        heading: '重新產生 RSS 訂閱網址？',
        body: '舊網址會立刻失效，已經用舊網址訂閱的閱讀器要換成新網址。',
        confirmLabel: '重新產生',
      });
      if (!ok) return;
    }
    const generation = this.generation;
    this.busy.set(true);
    this.api.createRssLink().subscribe({
      next: (made) => {
        this.busy.set(false);
        if (generation !== this.generation) return;
        this.url.set(this.api.rssLinkUrl(made.token, this.document.location.origin));
        this.status.set({ exists: true, created_at: made.created_at, last_used_at: null });
      },
      error: (e: unknown) => {
        this.busy.set(false);
        if (generation === this.generation)
          this.toast.danger(apiMessage(e, '無法產生 RSS 訂閱網址'));
      },
    });
  }

  async remove(): Promise<void> {
    if (this.busy()) return;
    const ok = await this.confirm.ask({
      heading: '停用 RSS 訂閱網址？',
      body: '網址會立刻失效，之後可以再產生新的。',
      confirmLabel: '停用',
      danger: true,
    });
    if (!ok) return;
    const generation = this.generation;
    this.busy.set(true);
    this.api.deleteRssLink().subscribe({
      next: () => {
        this.busy.set(false);
        if (generation !== this.generation) return;
        this.url.set('');
        this.status.set({ exists: false, created_at: null, last_used_at: null });
      },
      error: (e: unknown) => {
        this.busy.set(false);
        if (generation === this.generation)
          this.toast.danger(apiMessage(e, '無法停用 RSS 訂閱網址'));
      },
    });
  }

  async copy(): Promise<void> {
    const clipboard = this.document.defaultView?.navigator?.clipboard;
    try {
      if (!clipboard) throw new Error('no clipboard');
      await clipboard.writeText(this.url());
      this.toast.success('已複製 RSS 訂閱網址');
    } catch {
      this.toast.danger('無法複製，請手動選取網址');
    }
  }
}
