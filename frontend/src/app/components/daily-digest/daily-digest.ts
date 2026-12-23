import { PersonalRssLink } from '../personal-rss-link/personal-rss-link';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DOCUMENT } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../services/auth';
import { DailyDigestResult, DigestItem, DigestService } from '../../services/digest';
import { DigestMemory, digestKey } from '../../services/digest-memory';
import { MeService } from '../../services/me';
import { ReadEvents } from '../../services/read-events';
import { ToastService } from '../../ui/toast/toast';
import { apiMessage } from '../../shared/http-errors';
import { isHistoryNavigation } from '../../shared/page-memory';
import { stripHtml } from '../../shared/html';
import { ignoreShortcut } from '../../shared/shortcuts';
import { ObListRow } from '../../ui/list-row/list-row';
import { ListKey, ListKeys } from '../../shared/list-keys';
import { Shortcut, ShortcutHelp } from '../../shared/shortcut-help';
import { ObIcon } from '../../ui/icon/icon';
import { ReadProgressChip } from '../../shared/read-progress-chip';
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

/** A real calendar day written YYYY-MM-DD, as the date input and the URL carry it. */
function isCalendarDay(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return shiftDate(value, 0) === value;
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
  imports: [ShortcutHelp, ReadProgressChip, ListKeys, ObIcon, FormsModule, RouterLink, ObListRow, ObPageHeader, ObLoading, ObError, ObEmpty, PersonalRssLink],
  templateUrl: './daily-digest.html',
  styleUrl: './daily-digest.scss',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class DailyDigest implements OnDestroy {
  readonly auth = inject(AuthService);
  private api = inject(DigestService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private memory = inject(DigestMemory);
  private me = inject(MeService);
  private toast = inject(ToastService);
  private readEvents = inject(ReadEvents);
  private document = inject(DOCUMENT);
  /** Built for a back/forward step: the remembered day may be shown. */
  private readonly fromHistory = isHistoryNavigation(this.router);
  /** The day and zone the result on screen was asked for. */
  private loadedKey: string | null = null;
  readonly result = signal<DailyDigestResult | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly today = localDate(new Date());
  private readonly browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  /** The day and zone come back from the URL (?day=&tz=), so returning from an
   * article lands on the day the reader was on, not on today. */
  private readonly linked = this.route.snapshot.queryParamMap;
  timezone = this.linked.get('tz')?.trim() || this.browserZone;
  readonly day = signal(this.linkedDay());
  readonly isToday = computed(() => this.day() >= this.today);

  /** Preview text derived once per result, never markup in a list row. */
  /** 隱藏已讀: the day narrowed to unread rows, on screen only (the day kept
   * for the way back and 上一篇／下一篇 still hold every row). */
  readonly hideRead = signal(false);
  readonly visibleRows = computed(() =>
    this.hideRead() ? this.rows().filter((row) => row.article.is_read !== true) : this.rows(),
  );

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
      if (userId && this.fromHistory && untracked(() => this.restore(userId))) return;
      if (userId) this.load();
      else this.loading.set(false);
    });

    // Keep the day on screen for the way back from an article.
    effect(() => {
      const result = this.result();
      const owner = this.loadedFor;
      if (result && owner && this.loadedKey) {
        const key = this.loadedKey;
        untracked(() => this.memory.remember(key, owner, result));
      }
    });
  }

  /** Articles of the day on screen still unread (known only from backends
   * that send the read state). */
  readonly unreadIds = computed(() =>
    (this.result()?.items ?? []).filter((a) => a.is_read === false).map((a) => a.id),
  );
  readonly markingAll = signal(false);
  /** 快捷鍵 panel (shared/shortcut-help.ts): what this page handles. */
  showShortcuts = signal(false);
  readonly shortcuts: readonly Shortcut[] = [
    { keys: 'j／k', label: '下一篇／上一篇文章' },
    { keys: 'Enter', label: '開啟焦點所在的文章' },
    { keys: 'm', label: '切換已讀／未讀' },
    { keys: '[／]', label: '前一天／後一天' },
    { keys: '/', label: '搜尋' },
    { keys: '?', label: '顯示／隱藏快捷鍵說明' },
    { keys: 'Esc', label: '關閉快捷鍵說明' },
  ];


  /** 這天全部已讀: marks the day's unread articles read at once, shown read
   * straight away and put back if the write fails. */
  markDayRead(): void {
    const ids = this.unreadIds();
    const before = this.result();
    if (!ids.length || !before || this.markingAll()) return;
    const generation = this.generation;
    const marked = new Set(ids);
    this.markingAll.set(true);
    this.result.set({ ...before, items: before.items.map((a) => (marked.has(a.id) ? { ...a, is_read: true } : a)) });
    this.me.markAllRead({ article_ids: ids }).subscribe({
      next: (result) => {
        this.markingAll.set(false);
        this.readEvents.announce(ids, true);
        if (generation === this.generation) this.toast.info(`已標記 ${result.marked} 篇為已讀`);
      },
      error: (e: unknown) => {
        this.markingAll.set(false);
        if (generation !== this.generation) return;
        this.result.update((day) =>
          day ? { ...day, items: day.items.map((a) => (marked.has(a.id) ? { ...a, is_read: false } : a)) } : day,
        );
        this.toast.danger(apiMessage(e, '標記已讀失敗'));
      },
    });
  }

  private readonly pendingRead = signal<ReadonlySet<string>>(new Set());
  isReadPending = (id: string) => this.pendingRead().has(id);

  /** One row's read state, from its button or `m` on its focused title: shown
   * straight away and put back if the write fails. Rows carry a read state
   * only signed in. */
  toggleRead(article: DigestItem): void {
    if (article.is_read === undefined || this.isReadPending(article.id)) return;
    const wasRead = article.is_read;
    const generation = this.generation;
    const setRead = (value: boolean) => {
      this.result.update((day) =>
        day ? { ...day, items: day.items.map((a) => (a.id === article.id ? { ...a, is_read: value } : a)) } : day,
      );
      // Keep the day kept for the way back in step, as opened() does.
      const key = this.loadedKey;
      const owner = this.loadedFor;
      const result = this.result();
      if (key && owner && result) this.memory.remember(key, owner, result);
    };
    const setPending = (on: boolean) =>
      this.pendingRead.update((ids) => {
        const next = new Set(ids);
        if (on) next.add(article.id);
        else next.delete(article.id);
        return next;
      });
    setPending(true);
    setRead(!wasRead);
    (wasRead ? this.me.markUnread(article.id) : this.me.markRead(article.id)).subscribe({
      next: () => {
        setPending(false);
        this.readEvents.announce([article.id], !wasRead);
      },
      error: (e: unknown) => {
        setPending(false);
        if (generation !== this.generation) return;
        setRead(wasRead);
        this.toast.danger(apiMessage(e, wasRead ? '標為未讀失敗' : '標為已讀失敗'));
      },
    });
  }

  onListKey({ key, index }: ListKey): void {
    const article = this.visibleRows()[index]?.article;
    if (key === 'm' && article) this.toggleRead(article);
  }

  /** Opening an article marks it read (the reader does that), so the row kept
   * for the way back already shows it read. */
  opened(article: DigestItem): void {
    const key = this.loadedKey;
    if (article.is_read || !key) return;
    this.result.update((day) =>
      day ? { ...day, items: day.items.map((a) => (a.id === article.id ? { ...a, is_read: true } : a)) } : day,
    );
    const owner = this.loadedFor;
    const result = this.result();
    // The page may be torn down before the effect runs again.
    if (owner && result) this.memory.remember(key, owner, result);
  }

  /** Tells the article reader which day an article was opened from, so
   * 上一篇／下一篇 walk it. */
  get articleWalk(): { walk: 'digest'; key: string } | null {
    return this.loadedKey ? { walk: 'digest', key: this.loadedKey } : null;
  }

  /** Coming back from an article: the day that was on screen, shown before
   * the router restores the scroll position. */
  private restore(userId: string): boolean {
    const key = digestKey(this.day(), this.timezone);
    const result = this.memory.restore(key, userId);
    if (!result) return false;
    this.loadedKey = key;
    this.result.set(result);
    this.loading.set(false);
    return true;
  }

  private linkedDay(): string {
    const day = this.linked.get('day');
    return isCalendarDay(day) && day < this.today ? day : this.today;
  }

  setDay(value: string): void {
    if (!value) return;
    this.day.set(value > this.today ? this.today : value);
    this.syncUrl();
    this.load();
  }

  /** The form's 重新整理: also keeps a changed time zone in the URL. */
  submit(): void {
    this.syncUrl();
    this.load();
  }

  /** Today and the browser's own zone stay out of the URL. */
  private syncUrl(): void {
    const day = this.day();
    const zone = this.timezone.trim();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        day: day === this.today ? null : day,
        tz: zone && zone !== this.browserZone ? zone : null,
      },
      replaceUrl: true,
    });
  }

  shiftDay(delta: -1 | 1): void {
    this.setDay(shiftDate(this.day(), delta));
  }

  /** `[` and `]` step to the day before and after, like the two buttons;
   * nothing past today, and nothing while signed out or typing (the date and
   * time zone fields included). */
  onKeydown(event: KeyboardEvent): void {
    if (event.key !== '[' && event.key !== ']') return;
    if (!this.auth.session() || ignoreShortcut(event, this.document)) return;
    if (event.key === ']' && this.isToday()) return;
    event.preventDefault();
    this.shiftDay(event.key === '[' ? -1 : 1);
  }

  load(): void {
    if (!this.auth.session()) return;
    const generation = ++this.generation;
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.result.set(null);
    const key = digestKey(this.day(), this.timezone);
    this.request = this.api.get(this.day(), this.timezone).subscribe({
      next: (result) => {
        if (generation !== this.generation) return;
        this.loadedKey = key;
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
