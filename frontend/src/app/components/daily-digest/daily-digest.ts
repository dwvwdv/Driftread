import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../services/auth';
import { DailyDigestResult, DigestService } from '../../services/digest';
import { stripHtml } from '../../shared/html';
import { ObListRow } from '../../ui/list-row/list-row';
import { ObPageHeader } from '../../ui/page-header/page-header';
import { ObEmpty, ObError, ObLoading } from '../../ui/state/state';

/** YYYY-MM-DD for a local calendar day. */
function localDate(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

/** Calendar arithmetic on the date string itself, in UTC, so a DST change in
 * the browser's zone can never skip or repeat a day. */
function shiftDate(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + delta));
  return shifted.toISOString().slice(0, 10);
}

/**
 * One day of the reader's subscriptions, from GET /me/digest.
 *
 * Loads are keyed on the signed-in user id, not the session object: the
 * session is replaced on every token refresh, which used to wipe the page and
 * cancel an in-flight RSS download for the same reader.
 */
@Component({
  selector: 'app-daily-digest',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, ObListRow, ObPageHeader, ObLoading, ObError, ObEmpty],
  templateUrl: './daily-digest.html',
  styleUrl: './daily-digest.scss',
})
export class DailyDigest implements OnDestroy {
  readonly auth = inject(AuthService);
  private api = inject(DigestService);
  readonly result = signal<DailyDigestResult | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly today = localDate(new Date());
  timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  readonly day = signal(this.today);
  readonly isToday = computed(() => this.day() >= this.today);

  /** Preview text derived once per result, never markup in a list row. */
  readonly rows = computed(() => {
    const digest = this.result();
    if (!digest) return [];
    const clock = digestClock(digest.timezone);
    return digest.items.map((article) => {
      const stamp = article.timeline_at ?? article.published_at;
      return {
        article,
        preview: stripHtml(article.summary),
        // In the digest's own time zone, which is how the day was cut.
        time: stamp && clock ? clock.format(new Date(stamp)) : null,
        datetime: stamp ?? null,
      };
    });
  });

  private request?: Subscription;
  private generation = 0;
  private rssRequest?: Subscription;
  private loadedFor: string | null = null;

  constructor() {
    effect(() => {
      const userId = this.auth.session()?.user?.id ?? null;
      if (userId === this.loadedFor) return;
      this.loadedFor = userId;
      this.generation++;
      this.request?.unsubscribe();
      this.rssRequest?.unsubscribe();
      this.result.set(null);
      this.error.set('');
      if (userId) this.load();
      else this.loading.set(false);
    });
  }

  setDay(value: string): void {
    if (!value) return;
    this.day.set(value > this.today ? this.today : value);
    this.load();
  }

  shiftDay(delta: -1 | 1): void {
    this.setDay(shiftDate(this.day(), delta));
  }

  load(): void {
    if (!this.auth.session()) return;
    const generation = ++this.generation;
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.result.set(null);
    this.request = this.api.get(this.day(), this.timezone).subscribe({
      next: (result) => {
        if (generation !== this.generation) return;
        this.result.set(result);
        this.loading.set(false);
      },
      error: () => {
        if (generation !== this.generation) return;
        this.error.set('無法載入每日閱讀，請確認日期與時區後重試。');
        this.loading.set(false);
      },
    });
  }

  downloadRss(): void {
    const owner = this.auth.session()?.user.id;
    if (!owner) return;
    this.rssRequest?.unsubscribe();
    this.rssRequest = this.api.rss().subscribe({
      next: (xml) => {
        if (owner !== this.auth.session()?.user.id) return;
        const url = URL.createObjectURL(new Blob([xml], { type: 'application/rss+xml' }));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = 'driftread-personal.rss';
        anchor.click();
        URL.revokeObjectURL(url);
      },
      error: () => {
        if (owner === this.auth.session()?.user.id) this.error.set('無法下載個人 RSS，請重試。');
      },
    });
  }

  ngOnDestroy(): void {
    this.generation++;
    this.request?.unsubscribe();
    this.rssRequest?.unsubscribe();
  }
}

/** HH:mm in the digest's IANA zone; null if the browser does not know it. */
function digestClock(timeZone: string): Intl.DateTimeFormat | null {
  try {
    return new Intl.DateTimeFormat('zh-TW', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false });
  } catch {
    return null;
  }
}
