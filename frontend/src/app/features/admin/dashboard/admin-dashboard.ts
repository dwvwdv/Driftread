import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AdminService, StarterSeedsStatus } from '../../../services/admin';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { OperationsStatus, DiscoveryStats, FeedHealthSummary } from '../../../models';
import { ObCard } from '../../../ui/card/card';
import { ObIcon } from '../../../ui/icon/icon';
import { ObLoading, ObEmpty } from '../../../ui/state/state';
import { ObPageHeader } from '../../../ui/page-header/page-header';
import { ObStat } from '../../../ui/stat/stat';
import { ToastService } from '../../../ui/toast/toast';
import { DiscoveryControlPanel } from '../discovery-control/discovery-control';

/**
 * Console overview: discovery switch and counters, scheduler status, the two
 * on-demand pipeline actions, and a health warning list. Storage figures and the
 * cleanup tools live on their own page (AdminStorage) so this one stays short.
 *
 * Everything loads in ngOnInit. The old admin page could not do that — it held the
 * key in a non-persisted signal, so any request fired before the operator typed it
 * was a guaranteed 403, and every panel needed a manual "load" button. With the
 * key in sessionStorage and the route behind a guard, a key is guaranteed present
 * by the time this renders.
 */
@Component({
  selector: 'app-admin-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    ObCard,
    ObIcon,
    ObLoading,
    ObEmpty,
    ObPageHeader,
    ObStat,
    DiscoveryControlPanel,
  ],
  templateUrl: './admin-dashboard.html',
  styleUrl: './admin-dashboard.scss',
})
export class AdminDashboard implements OnInit {
  private admin = inject(AdminService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  protected stats = signal<DiscoveryStats | null>(null);
  protected unhealthy = signal<FeedHealthSummary[]>([]);
  /** The health list didn't load: the panel says so rather than reporting all clear. */
  protected unhealthyFailed = signal(false);
  protected loading = signal(true);
  protected running = signal(false);
  protected discoveryAllowed = signal(false);
  protected refreshing = signal(false);
  protected operations = signal<OperationsStatus | null>(null);
  protected operationsLoading = signal(true);
  /** Shown while the catalog is nearly empty; null when unknown or not worth showing. */
  protected seeds = signal<StarterSeedsStatus | null>(null);
  protected seeding = signal(false);
  /** Below this many active sources the overview offers the bundled starters. */
  protected readonly smallCatalog = 10;
  private snapshotRequest = 0;
  /** Kinds whose latest run stays visible even when refresh fills the recent list. */
  protected readonly latestKinds = ['retention', 'article_cap', 'article_ttl', 'storage'];

  protected runStatus(status: string): string {
    return (
      (
        {
          running: '執行中',
          completed: '完成',
          success: '完成',
          succeeded: '完成',
          cancelled: '已取消',
          failed: '失敗',
          partial: '部分失敗',
          interrupted: '中斷',
        } as Record<string, string>
      )[status] ?? status
    );
  }

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    const request = ++this.snapshotRequest;
    this.operationsLoading.set(true);
    this.admin.operations().subscribe({
      next: (snapshot) => {
        if (request !== this.snapshotRequest) return;
        this.operations.set(snapshot);
        this.operationsLoading.set(false);
      },
      error: () => {
        if (request !== this.snapshotRequest) return;
        this.operations.set(null);
        this.operationsLoading.set(false);
      },
    });
    this.loading.set(true);
    this.admin.stats().subscribe({
      next: (stats) => {
        this.stats.set(stats);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });

    this.admin.starterSeeds().subscribe({
      next: (status) => this.seeds.set(status),
      error: () => this.seeds.set(null),
    });

    this.unhealthyFailed.set(false);
    this.admin.listUnhealthy(50, 10).subscribe({
      next: (feeds) => this.unhealthy.set(feeds),
      // Reported by AdminService and kept to this panel, so it does not block the
      // page — but it must not read as "no unhealthy sources".
      error: () => {
        this.unhealthy.set([]);
        this.unhealthyFailed.set(true);
      },
    });
  }

  protected runCycle(): void {
    if (!this.discoveryAllowed() || this.running()) return;
    this.running.set(true);
    this.admin.runCycle().subscribe({
      next: (summary) => {
        this.running.set(false);
        if (summary.paused) {
          this.toast.info('探索已暫停，待探索佇列已保留');
          this.load();
          return;
        }
        // Bracket access: DiscoveryCycleSummary's stage fields are
        // Record<string, number>, and noPropertyAccessFromIndexSignature rejects
        // dotted access on an index signature.
        const created = summary.harvest['targets_created'] ?? 0;
        const candidates = summary.probe['candidates_new'] ?? 0;
        this.toast.success(
          `完成：新增待探測 ${created}、新候選 ${candidates}、入庫 ${summary.imported}`,
        );
        this.load();
      },
      error: () => this.running.set(false),
    });
  }

  protected refreshDue(): void {
    this.refreshing.set(true);
    this.admin.refreshDue().subscribe({
      next: (summary) => {
        this.refreshing.set(false);
        this.toast.success(
          `處理 ${summary.processed}：更新 ${summary.updated}、未變更 ${summary.not_modified}、` +
            `新文章 ${summary.new_articles}、失敗 ${summary.failed}、封存 ${summary.archived}`,
        );
        this.load();
      },
      error: () => this.refreshing.set(false),
    });
  }

  protected async importSeeds(): Promise<void> {
    const status = this.seeds();
    if (!status || this.seeding()) return;
    const accepted = await this.confirm.ask({
      heading: '匯入內建的中文起始來源？',
      body: `會加入 ${status.feeds} 個中文來源（worker 下一輪抓第一批文章），並把 ${status.targets} 個網站排進待探測佇列。已經存在的不會重複建立。`,
      confirmLabel: '匯入',
    });
    if (!accepted) return;
    this.seeding.set(true);
    this.admin.importStarterSeeds().subscribe({
      next: (result) => {
        this.seeding.set(false);
        this.toast.success(
          `已加入或更新 ${result.feeds} 個來源，${result.targets.accepted + result.targets.requeued} 個網站排進探測佇列`,
        );
        this.load();
      },
      error: () => this.seeding.set(false),
    });
  }
}
