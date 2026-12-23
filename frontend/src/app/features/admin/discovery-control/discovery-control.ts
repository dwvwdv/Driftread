import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  OnDestroy,
  OnInit,
  Output,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminService, DiscoveryControl } from '../../../services/admin';
import { ObCard } from '../../../ui/card/card';
import { ToastService } from '../../../ui/toast/toast';

@Component({
  selector: 'app-discovery-control',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ObCard],
  template: `
    <ob-card heading="自動探索" meta="EXPLORATION">
      <p role="status">
        {{
          loading()
            ? '讀取狀態中…'
            : !state()
              ? '無法讀取探索狀態'
              : !state()!.deployment_enabled
                ? '部署尚未開放自動探索'
                : state()!.enabled
                  ? '已啟用'
                  : '已暫停'
        }}
      </p>
      <p class="hint">
        暫停新的自動採集與探測，保留待探索佇列。來源評審由獨立設定控制， 既有來源的 RSS
        更新照常。正在跑的探索通常於一秒內取消；已送出的請求或資料庫交易仍可能完成。
      </p>
      @if (state() && !state()!.deployment_enabled) {
        <p class="hint">請先由維運開放自動探索。這裡的啟用選項不會繞過部署限制。</p>
      }
      @if (state()?.backlog; as backlog) {
        <p class="backlog" data-backlog [class.backlog--full]="backlog.paused">
          待審核候選 {{ backlog.pending }} 個{{
            backlog.enabled ? '，上限 ' + backlog.max_pending + ' 個' : '，未設上限'
          }}{{ backlog.paused ? '：已達上限，探測暫停中，審核到低於上限後自動恢復' : '' }}
        </p>
        <form class="backlog-form" (ngSubmit)="saveBacklog()">
          <fieldset [disabled]="busy() || loading()">
            <label class="ob-checkbox"
              ><input type="checkbox" name="backlogEnabled" [(ngModel)]="backlogDraft.enabled" />
              待審核達上限時自動停止探測</label
            >
            <label class="field"
              ><span>待審核上限（個）</span>
              <input
                class="ob-input"
                name="maxPending"
                type="number"
                min="1"
                max="10000"
                step="1"
                required
                [(ngModel)]="backlogDraft.max_pending"
              />
            </label>
            <button type="submit" class="ob-btn ob-btn--ghost ob-btn--sm">儲存上限</button>
          </fieldset>
        </form>
      } @else if (state()?.backlog === null && !loading()) {
        <p class="hint">無法讀取待審核數量</p>
      }
      <div cardActions>
        <button
          type="button"
          class="ob-btn ob-btn--primary ob-btn--sm"
          [disabled]="
            busy() || loading() || !state() || (!state()!.enabled && !state()!.deployment_enabled)
          "
          (click)="toggle()"
        >
          {{ busy() ? '更新中…' : state()?.enabled ? '暫停探索' : '啟用探索' }}
        </button>
        <button
          type="button"
          class="ob-btn ob-btn--ghost ob-btn--sm"
          [disabled]="busy()"
          (click)="load()"
        >
          重新讀取狀態
        </button>
      </div>
    </ob-card>
  `,
  styles: [
    `
      .hint {
        color: var(--text-dim);
        font-size: var(--text-sm);
        margin-top: var(--sp-2);
      }
      .backlog {
        margin-top: var(--sp-3);
      }
      .backlog--full {
        color: var(--warning-ink);
        font-weight: 600;
      }
      .backlog-form fieldset {
        border: 0;
        padding: 0;
        margin: var(--sp-2) 0 0;
        display: grid;
        gap: var(--sp-2);
        justify-items: start;
      }
      .field {
        display: grid;
        gap: var(--sp-1);
      }
      :host {
        display: block;
        margin-bottom: var(--sp-5);
      }
    `,
  ],
})
export class DiscoveryControlPanel implements OnInit, OnDestroy {
  private admin = inject(AdminService);
  private toast = inject(ToastService);
  @Output() activeChange = new EventEmitter<boolean>();
  protected state = signal<DiscoveryControl | null>(null);
  protected busy = signal(false);
  protected loading = signal(false);
  protected backlogDraft = { enabled: true, max_pending: 100 };
  private sequence = 0;
  ngOnInit(): void {
    this.load();
  }
  ngOnDestroy(): void {
    ++this.sequence;
  }
  /** keepDraft: after a failed save, show the stored limit but keep the edit. */
  protected load(keepDraft = false): void {
    if (this.busy()) return;
    const seq = ++this.sequence;
    this.loading.set(true);
    this.activeChange.emit(false);
    this.admin.discoveryControl().subscribe({
      next: (state) => {
        if (seq === this.sequence) {
          this.state.set(state);
          if (state.backlog && !keepDraft) {
            this.backlogDraft = {
              enabled: state.backlog.enabled,
              max_pending: state.backlog.max_pending,
            };
          }
          this.loading.set(false);
          this.activeChange.emit(state.effective_enabled);
        }
      },
      error: () => {
        if (seq === this.sequence) {
          this.state.set(null);
          this.loading.set(false);
        }
      },
    });
  }
  protected toggle(): void {
    const current = this.state();
    if (!current || this.busy() || this.loading()) return;
    const seq = ++this.sequence;
    this.busy.set(true);
    this.admin.setDiscoveryEnabled(!current.enabled, current.version).subscribe({
      next: (state) => {
        if (seq !== this.sequence) return;
        this.state.set(state);
        this.busy.set(false);
        this.activeChange.emit(state.effective_enabled);
        this.toast.success(
          state.enabled ? '已啟用探索，將依排程接續佇列' : '已暫停探索，待探索佇列已保留',
        );
      },
      error: () => {
        if (seq === this.sequence) {
          this.busy.set(false);
          this.load();
        }
      },
    });
  }
  protected saveBacklog(): void {
    const backlog = this.state()?.backlog;
    if (!backlog || this.busy() || this.loading()) return;
    const value = {
      enabled: this.backlogDraft.enabled,
      max_pending: this.backlogDraft.max_pending,
    };
    if (
      !Number.isInteger(value.max_pending) ||
      value.max_pending < 1 ||
      value.max_pending > 10000
    ) {
      this.toast.warning('待審核上限須為 1–10000 的整數');
      return;
    }
    const seq = ++this.sequence;
    this.busy.set(true);
    this.admin.saveGlobalSetting('discovery.backlog', value, backlog.version).subscribe({
      next: () => {
        if (seq !== this.sequence) return;
        this.busy.set(false);
        this.toast.success('待審核上限已儲存，下一輪探索生效');
        this.load();
      },
      error: () => {
        if (seq !== this.sequence) return;
        this.busy.set(false);
        // 409: another administrator saved first; show theirs, keep this edit.
        this.load(true);
      },
    });
  }
}
