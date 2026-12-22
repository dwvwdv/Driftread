import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AuthService } from '../../services/auth';
import { AutoReadPreference } from '../../services/auto-read';
import { ReaderTextSizeService } from '../../services/reader-text-size';
import { ReadingProgressService } from '../../services/reading-progress';
import { RecentSearches } from '../../services/recent-searches';
import { ToastService } from '../../ui/toast/toast';

/**
 * 「這個瀏覽器」 on the preferences page: the reading choices and traces kept
 * in this browser's localStorage rather than on the account, gathered in one
 * place so they can be seen and cleared without visiting each page.
 */
@Component({
  selector: 'app-browser-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './browser-settings.html',
  styleUrl: './browser-settings.scss',
})
export class BrowserSettings {
  private auth = inject(AuthService);
  protected autoRead = inject(AutoReadPreference);
  protected textSize = inject(ReaderTextSizeService);
  protected recent = inject(RecentSearches);
  private progress = inject(ReadingProgressService);
  private toast = inject(ToastService);

  private owner = computed(() => this.auth.session()?.user?.id ?? null);
  protected progressCount = computed(() => {
    const owner = this.owner();
    return owner ? this.progress.count(owner) : 0;
  });

  onAutoRead(checked: boolean): void {
    this.autoRead.set(checked);
  }

  onSans(checked: boolean): void {
    if (checked !== this.textSize.sans()) this.textSize.toggleFont();
  }

  clearRecent(): void {
    this.recent.clear();
    this.toast.info('已清除最近搜尋');
  }

  clearProgress(): void {
    const owner = this.owner();
    if (!owner) return;
    this.progress.forget(owner);
    this.toast.info('已清除讀到一半的位置');
  }
}
