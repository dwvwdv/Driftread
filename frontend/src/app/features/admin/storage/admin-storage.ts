import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { AdminService } from '../../../services/admin';
import { formatMiB, formatSignedMiB } from '../../../shared/bytes';
import { ArticleStorageStats, StorageHistory } from '../../../models';
import { ObCard } from '../../../ui/card/card';
import { ObIcon } from '../../../ui/icon/icon';
import { ObLoading, ObEmpty } from '../../../ui/state/state';
import { ObPageHeader } from '../../../ui/page-header/page-header';
import { ObStat } from '../../../ui/stat/stat';
import { StorageInsights } from '../storage-insights/storage-insights';
import { ArticleCapControl } from '../article-cap/article-cap-control';
import { ArticleTtlControl } from '../article-ttl/article-ttl-control';
import { DbMaintenance } from '../db-maintenance/db-maintenance';

/**
 * Storage and capacity: the current usage snapshot, daily growth, per-source
 * insights, and the three tools that remove or compact data.
 *
 * Split out of the overview so the operator sees health first and only comes
 * here when deciding whether something needs cleaning up.
 */
@Component({
  selector: 'app-admin-storage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    DecimalPipe,
    ObCard,
    ObIcon,
    ObLoading,
    ObEmpty,
    ObPageHeader,
    ObStat,
    StorageInsights,
    ArticleCapControl,
    ArticleTtlControl,
    DbMaintenance,
  ],
  templateUrl: './admin-storage.html',
  styleUrl: './admin-storage.scss',
})
export class AdminStorage implements OnInit {
  private admin = inject(AdminService);

  protected storage = signal<ArticleStorageStats | null>(null);
  protected storageLoading = signal(true);
  protected history = signal<StorageHistory | null>(null);
  protected historyLoading = signal(true);
  private request = 0;
  private insights = viewChild(StorageInsights);

  protected bytes(value: number): string {
    return formatMiB(value);
  }

  protected dailyBytes(value: number): string {
    return formatSignedMiB(value);
  }

  ngOnInit(): void {
    // The insights panel loads itself on init; only later refreshes reach it.
    this.load(false);
  }

  protected load(reloadInsights = true): void {
    const request = ++this.request;
    if (reloadInsights) this.insights()?.load();
    this.storageLoading.set(true);
    this.historyLoading.set(true);
    this.admin.storageHistory().subscribe({
      next: (history) => {
        if (request !== this.request) return;
        this.history.set(history);
        this.historyLoading.set(false);
      },
      error: () => {
        if (request !== this.request) return;
        this.history.set(null);
        this.historyLoading.set(false);
      },
    });
    this.admin.storageStats().subscribe({
      next: (snapshot) => {
        if (request !== this.request) return;
        this.storage.set(snapshot);
        this.storageLoading.set(false);
      },
      error: () => {
        if (request !== this.request) return;
        this.storage.set(null);
        this.storageLoading.set(false);
      },
    });
  }
}
