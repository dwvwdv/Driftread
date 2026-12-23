import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { map, Observable } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../services/admin';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { ObEmpty, ObError, ObLoading } from '../../../ui/state/state';
import { ToastService } from '../../../ui/toast/toast';

interface CategoryRow {
  /** The category or tag as stored. */
  category: string;
  count: number;
}

const WORDS = {
  category: { name: '分類', empty: '還沒有任何來源設定分類。', cleared: '會變成沒有分類' },
  tag: { name: '標籤', empty: '還沒有任何來源設定標籤。', cleared: '會拿掉這個標籤' },
} as const;

/**
 * 分類整理: categories are free text, so one topic drifts into several
 * spellings and splits the catalogue's filter. Lists every spelling with its
 * source count and renames one onto another (which merges them). Loaded only
 * when the panel is opened.
 */
@Component({
  selector: 'app-admin-categories',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ObEmpty, ObError, ObLoading],
  templateUrl: './admin-categories.html',
  styleUrl: './admin-categories.scss',
})
export class AdminCategories {
  private admin = inject(AdminService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);

  /** Which label this panel tidies: a source's category or its tags. */
  readonly kind = input<'category' | 'tag'>('category');
  protected words = () => WORDS[this.kind()];

  protected rows = signal<CategoryRow[] | null>(null);
  protected loading = signal(false);
  protected failed = signal(false);
  protected busy = signal<string | null>(null);
  /** New name typed per category, keyed by the current name. */
  protected drafts: Record<string, string> = {};

  protected onToggle(open: boolean): void {
    if (open && this.rows() === null && !this.loading()) this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.counts().subscribe({
      next: ({ items }) => {
        this.rows.set(items);
        this.drafts = {};
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }

  protected async rename(row: CategoryRow): Promise<void> {
    const to = (this.drafts[row.category] ?? '').trim();
    if (to === row.category || this.busy()) return;
    const merging = this.rows()?.some((r) => r.category === to);
    const ok = await this.confirm.ask({
      heading: to ? `把「${row.category}」改成「${to}」？` : `清除「${row.category}」？`,
      body: to
        ? `${row.count} 個來源會改用「${to}」${merging ? `，和既有的${this.words().name}合併` : ''}。`
        : `${row.count} 個來源${this.words().cleared}。`,
      confirmLabel: to ? '改名' : '清除',
      danger: !to,
    });
    if (!ok) return;
    this.busy.set(row.category);
    const rename =
      this.kind() === 'tag'
        ? this.admin.renameTag(row.category, to)
        : this.admin.renameCategory(row.category, to);
    rename.subscribe({
      next: ({ updated }) => {
        this.busy.set(null);
        this.toast.success(`已更新 ${updated} 個來源`);
        this.load();
      },
      error: () => this.busy.set(null),
    });
  }

  private counts(): Observable<{ items: CategoryRow[] }> {
    if (this.kind() === 'tag') {
      return this.admin
        .tagCounts()
        .pipe(
          map(({ items }) => ({ items: items.map((i) => ({ category: i.tag, count: i.count })) })),
        );
    }
    return this.admin.categoryCounts();
  }
}
