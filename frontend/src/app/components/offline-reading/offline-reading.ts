import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth';
import { OfflineReadingService } from '../../offline/offline-reading';
import { OfflineView } from '../../offline/offline-state';
import { toggleOffline } from '../../offline/offline-toggle';
import { OfflineKind } from '../../offline/offline-store';
import { stripHtml } from '../../shared/html';
import { ObCallout } from '../../ui/callout/callout';
import { ObIcon } from '../../ui/icon/icon';
import { ObListRow } from '../../ui/list-row/list-row';
import { ListKey, ListKeys } from '../../shared/list-keys';
import { Shortcut, ShortcutHelp } from '../../shared/shortcut-help';
import { ObPageHeader } from '../../ui/page-header/page-header';
import { ObEmpty, ObLoading } from '../../ui/state/state';
import { ToastService } from '../../ui/toast/toast';

/**
 * /me/offline — the PWA reading exit (issue #92). Lists the bounded /me/sync
 * snapshot (most recent 100 summaries) cached on this device, readable
 * offline, with read / favorite / read-later queued for replay.
 */
@Component({
  selector: 'app-offline-reading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ShortcutHelp, ListKeys, DatePipe, RouterLink, ObCallout, ObIcon, ObListRow, ObPageHeader, ObEmpty, ObLoading],
  templateUrl: './offline-reading.html',
  styleUrl: './offline-reading.scss',
})
export class OfflineReading {
  protected auth = inject(AuthService);
  protected offline = inject(OfflineReadingService);
  private toast = inject(ToastService);

  /** Previews derived once per snapshot, not per change-detection pass. */
  protected rows = computed(() =>
    this.offline.items().map((view) => ({ view, preview: stripHtml(view.article.summary) })),
  );

  protected async sync(): Promise<void> {
    const result = await this.offline.sync();
    if (!result.ok) {
      const message = this.offline.error();
      if (message) this.toast.danger(message);
      return;
    }
    if (result.dropped > 0) {
      this.toast.warning(`${result.dropped} 項離線操作因文章已無法存取而取消`);
    } else {
      this.toast.success('已同步到這台裝置');
    }
  }

  protected titleOf(view: OfflineView): string {
    return view.article.title || '（無標題）';
  }

  protected toggle(view: OfflineView, kind: OfflineKind): Promise<void> {
    return toggleOffline(this.offline, this.toast, view, kind);
  }

  /** `m`／`f`／`s` on the focused title, the same letters 我的閱讀 uses; only
   * while the row buttons are there (a signed-in session on this device). */
  protected onListKey({ key, index }: ListKey): void {
    const view = this.rows()[index]?.view;
    if (!view || this.offline.mode() !== 'session') return;
    const kind: OfflineKind | null = key === 'm' ? 'read' : key === 'f' ? 'favorite' : key === 's' ? 'read_later' : null;
    if (kind) void this.toggle(view, kind);
  }

  /** 快捷鍵 panel (shared/shortcut-help.ts): what this page handles. */
  protected showShortcuts = signal(false);
  protected readonly shortcuts: readonly Shortcut[] = [
    { keys: 'j／k', label: '下一篇／上一篇文章' },
    { keys: 'Enter', label: '開啟焦點所在的文章' },
    { keys: 'm', label: '切換已讀／未讀（登入中）' },
    { keys: 'f', label: '收藏／取消收藏（登入中）' },
    { keys: 's', label: '加入／移出稍後讀（登入中）' },
    { keys: '/', label: '搜尋' },
    { keys: '?', label: '顯示／隱藏快捷鍵說明' },
    { keys: 'Esc', label: '關閉快捷鍵說明' },
  ];
}
