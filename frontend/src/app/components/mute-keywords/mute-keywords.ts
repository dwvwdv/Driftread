import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { MeService } from '../../services/me';
import { AuthService } from '../../services/auth';
import { apiMessage } from '../../shared/http-errors';
import { ObLoading, ObError } from '../../ui/state/state';
import { ToastService } from '../../ui/toast/toast';
import { MuteKeyword } from '../../models';

/** Same cap as MAX_MUTE_KEYWORDS in backend/routers/mute_keywords.py. */
export const MAX_MUTE_KEYWORDS = 50;

/**
 * Keyword mutes for 「我的閱讀」: an article whose title contains one of
 * these words (case-insensitive) is left out of the reading stream and its
 * unread counts. Backed by GET/POST/DELETE /me/mute-keywords.
 *
 * Writes are not optimistic: each add or remove waits for the server, so a
 * failure never leaves the list showing a keyword the server doesn't have.
 */
@Component({
  selector: 'app-mute-keywords',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ObLoading, ObError],
  templateUrl: './mute-keywords.html',
  styleUrl: './mute-keywords.scss',
})
export class MuteKeywords {
  private auth = inject(AuthService);
  private me = inject(MeService);
  private toast = inject(ToastService);

  readonly max = MAX_MUTE_KEYWORDS;
  loading = signal(false);
  error = signal('');
  keywords = signal<MuteKeyword[]>([]);
  draft = signal('');
  adding = signal(false);
  /** Ids with a DELETE in flight, so their button can't be pressed twice. */
  removing = signal<ReadonlySet<string>>(new Set());

  full = computed(() => this.keywords().length >= MAX_MUTE_KEYWORDS);

  private loadedFor: string | null = null;
  /** Same stale-response guard as Preferences.load(): see its comment. */
  private loadGeneration = 0;

  constructor() {
    effect(() => {
      const userId = this.auth.session()?.user?.id ?? null;
      if (!userId) {
        this.loadedFor = null;
        this.loadGeneration += 1;
        this.keywords.set([]);
        return;
      }
      if (this.loadedFor === userId) return;
      this.loadedFor = userId;
      this.load();
    });
  }

  load(): void {
    const generation = ++this.loadGeneration;
    this.loading.set(true);
    this.error.set('');
    this.me.listMuteKeywords().subscribe({
      next: (rows) => {
        if (generation !== this.loadGeneration) return;
        this.keywords.set(rows);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        if (generation !== this.loadGeneration) return;
        this.error.set(apiMessage(e, '無法載入靜音關鍵字'));
        this.loading.set(false);
      },
    });
  }

  add(): void {
    const keyword = this.draft().split(/\s+/).filter(Boolean).join(' ');
    if (!keyword || this.adding() || this.full()) return;
    if (this.keywords().some((k) => k.keyword.toLowerCase() === keyword.toLowerCase())) {
      this.toast.info('已經有這個關鍵字');
      return;
    }
    const generation = this.loadGeneration;
    this.adding.set(true);
    this.me.addMuteKeyword(keyword).subscribe({
      next: (row) => {
        this.adding.set(false);
        if (generation !== this.loadGeneration) return;
        this.keywords.update((rows) => [...rows, row]);
        this.draft.set('');
      },
      error: (e: unknown) => {
        this.adding.set(false);
        this.toast.danger(apiMessage(e, '新增失敗'));
      },
    });
  }

  remove(row: MuteKeyword): void {
    if (this.removing().has(row.id)) return;
    const generation = this.loadGeneration;
    this.removing.update((ids) => new Set(ids).add(row.id));
    const done = () =>
      this.removing.update((ids) => {
        const next = new Set(ids);
        next.delete(row.id);
        return next;
      });
    this.me.removeMuteKeyword(row.id).subscribe({
      next: () => {
        done();
        if (generation !== this.loadGeneration) return;
        this.keywords.update((rows) => rows.filter((k) => k.id !== row.id));
      },
      error: (e: unknown) => {
        done();
        this.toast.danger(apiMessage(e, '移除失敗'));
      },
    });
  }
}
