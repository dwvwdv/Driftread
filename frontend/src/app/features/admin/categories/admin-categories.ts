import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../services/admin';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { ObEmpty, ObError, ObLoading } from '../../../ui/state/state';
import { ToastService } from '../../../ui/toast/toast';

interface CategoryRow {
  category: string;
  count: number;
}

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
    this.admin.categoryCounts().subscribe({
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
        ? `${row.count} 個來源會改用「${to}」${merging ? '，和既有的分類合併' : ''}。`
        : `${row.count} 個來源會變成沒有分類。`,
      confirmLabel: to ? '改名' : '清除',
      danger: !to,
    });
    if (!ok) return;
    this.busy.set(row.category);
    this.admin.renameCategory(row.category, to).subscribe({
      next: ({ updated }) => {
        this.busy.set(null);
        this.toast.success(`已更新 ${updated} 個來源`);
        this.load();
      },
      error: () => this.busy.set(null),
    });
  }
}
