import { A11yModule } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ManageSessionService } from '../../services/manage-session';
import { AdminService, ReviewQueueCounts } from '../../services/admin';
import { ObIcon, IconName } from '../../ui/icon/icon';
import { ObThemeToggle } from '../../ui/theme-toggle/theme-toggle';
import { ToastService } from '../../ui/toast/toast';
import { apiMessage } from '../../shared/http-errors';

interface AdminNavItem {
  path: string;
  label: string;
  icon: IconName;
  /** Shows the review queue count beside the item. */
  badge?: 'review';
}

interface AdminNavGroup {
  label: string;
  items: readonly AdminNavItem[];
}

/**
 * Shell for the operator console.
 *
 * Deliberately unlike the public layout: a sidebar rather than a top bar, tighter
 * spacing, smaller type, more information per screen. The visual difference is
 * the point — crossing from the reader-facing site into the console should be
 * unmistakable, which it was not when both rendered inside the same toolbar and
 * the same centred 1200px column.
 *
 * Structure weight is dialled to 6 here against 7 outside (see --offset-sm): an
 * operator screen wants density, not presence.
 */
@Component({
  selector: 'app-admin-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [A11yModule, RouterOutlet, RouterLink, RouterLinkActive, ObIcon, ObThemeToggle],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.scss',
})
export class AdminLayout {
  private keys = inject(ManageSessionService);
  private toast = inject(ToastService);
  private router = inject(Router);
  // Typed on inject() rather than as inject(ElementRef<HTMLElement>): the latter
  // resolves to ElementRef<any>, which makes nativeElement untyped and rejects the
  // generic querySelector call below.
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  private admin = inject(AdminService);

  protected drawerOpen = signal(false);
  /** Null until loaded, or when the counts could not be read. */
  protected queue = signal<ReviewQueueCounts | null>(null);
  private queueLoadedAt = 0;

  /**
   * Grouped by what the operator is doing: checking status, deciding about
   * sources, steering discovery, or changing how the service runs. A flat list
   * of ten-plus entries was hard to scan once every phase added a page.
   */
  protected groups: readonly AdminNavGroup[] = [
    {
      label: '狀態',
      items: [
        { path: 'dashboard', label: '總覽', icon: 'monitor' },
        { path: 'storage', label: '儲存與容量', icon: 'archive' },
      ],
    },
    {
      label: '信息源',
      items: [
        { path: 'candidates', label: '候選審核', icon: 'check', badge: 'review' },
        { path: 'source-review', label: 'AI 來源評審', icon: 'info' },
        { path: 'feeds', label: '信息源管理', icon: 'bookmark' },
        { path: 'import', label: '匯入', icon: 'upload' },
        { path: 'cleanup', label: '批量清理', icon: 'block' },
      ],
    },
    {
      label: '探索',
      items: [
        { path: 'discovery-profiles', label: '探測方向', icon: 'star' },
        { path: 'pending-sources', label: '待探索來源', icon: 'search' },
        { path: 'frontier', label: '探測與目錄', icon: 'restore' },
      ],
    },
    {
      label: '設定',
      items: [
        { path: 'runtime', label: '執行設定', icon: 'refresh' },
        { path: 'admins', label: '管理員', icon: 'lock' },
        { path: 'mcp-connections', label: 'MCP 連線', icon: 'external' },
      ],
    },
  ];

  constructor() {
    this.refreshQueue();
    // Navigating closes the drawer, but focus is not restored here: the click
    // that navigated already moved the user on, and the destination should own
    // focus rather than the trigger they came from.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.drawerOpen.set(false);
        this.refreshQueue();
      });
  }

  /**
   * Re-read on navigation so a decision made on one page shows in the badge on
   * the next, at most every 10 seconds so quick clicks do not each cost a query.
   */
  private refreshQueue(): void {
    const now = Date.now();
    if (now - this.queueLoadedAt < 10_000) return;
    this.queueLoadedAt = now;
    this.admin.reviewQueue().subscribe((counts) => this.queue.set(counts));
  }

  protected badgeLabel(counts: ReviewQueueCounts): string {
    return counts.awaiting
      ? `待審核 ${counts.pending} 項，其中 ${counts.awaiting} 項待複審`
      : `待審核 ${counts.pending} 項`;
  }

  protected toggleDrawer(): void {
    this.drawerOpen.update((open) => !open);
  }

  /**
   * Dismisses the drawer and puts focus back on the hamburger.
   *
   * The restore has to be explicit here. Unlike the public layout — whose drawer
   * lives inside an @if, so CDK destroys the trap and restores focus itself —
   * this sidebar is always in the DOM (it doubles as the desktop navigation), so
   * closing only *disables* the trap. Without this the keyboard user is left
   * focused on a link inside a now-hidden panel.
   */
  protected closeDrawer(): void {
    if (!this.drawerOpen()) return;
    this.drawerOpen.set(false);
    // After the class change has been applied, so the hamburger is focusable.
    queueMicrotask(() => {
      this.host.nativeElement.querySelector<HTMLButtonElement>('.hamburger')?.focus();
    });
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.closeDrawer();
  }

  /** Revoke the elevated session before returning to the login screen. */
  protected async lock(): Promise<void> {
    try {
      await this.keys.logout();
      await this.router.navigate(['/manage/login']);
    } catch (error) {
      this.toast.danger(apiMessage(error, '無法撤銷後台 session，已清除本機登入'));
      await this.router.navigate(['/manage/login']);
    }
  }
}
