import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  CapacityLevel,
  MaintenanceAction,
  MaintenancePlan,
  MaintenanceRun,
  MaintenanceTablePlan,
} from '../../../models';
import { AdminService } from '../../../services/admin';
import { formatMiB } from '../../../shared/bytes';
import { ObCallout, CalloutTone } from '../../../ui/callout/callout';
import { ObCard } from '../../../ui/card/card';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { ObLoading } from '../../../ui/state/state';
import { ToastService } from '../../../ui/toast/toast';

/** Poll while a run is in flight; VACUUM FULL is bounded to 10 minutes server-side. */
export const POLL_MS = 5000;
const MAX_POLLS = 150;

export const REASON_LABELS: Record<string, string> = {
  full_vacuum_disabled: '未啟用 DB_VACUUM_FULL_ENABLED',
  free_space_unmeasured: '尚未量測可重用空間',
  reclaim_too_small: '可回收空間太少（需至少 16 MiB 且達表大小 20%）',
  insufficient_headroom: '配額餘裕不足以重寫此表',
  cooldown: '24 小時內已對此表執行過',
  busy: '已有維護作業執行中',
  pgstattuple_missing: '未安裝 pgstattuple 擴充，無法量測',
  permission_denied: '資料庫角色沒有執行 pgstattuple 的權限',
  lock_timeout: '表正被鎖定，稍後再量測',
  database_url_missing: '未設定 DATABASE_URL',
  connection_failed: '無法建立維護連線',
  measurement_failed: '量測失敗',
};

const LEVEL: Record<CapacityLevel, { label: string; tone: CalloutTone }> = {
  ok: { label: '正常', tone: 'info' },
  warning: { label: '已達 80%', tone: 'warning' },
  critical: { label: '已達 90%', tone: 'danger' },
  exceeded: { label: '已超過配額', tone: 'danger' },
};

const STATUS: Record<MaintenanceRun['status'], string> = {
  running: '執行中',
  succeeded: '完成',
  failed: '失敗',
  skipped: '未執行',
  interrupted: '中斷',
};

@Component({
  selector: 'app-db-maintenance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ObCard, ObCallout, ObLoading, DatePipe, DecimalPipe],
  template: `
    <ob-card heading="資料庫容量與維護" meta="VACUUM">
      @if (loading() && !plan()) {
        <ob-loading label="讀取資料庫狀態中" />
      } @else if (plan(); as p) {
        <p role="status" data-capacity>
          資料庫 {{ mib(p.database_bytes) }} / 配額 {{ mib(p.quota_bytes) }}（{{
            p.usage_ratio * 100 | number: '1.0-1'
          }}%）：{{ level().label }}
        </p>
        @if (p.level !== 'ok') {
          <ob-callout [tone]="level().tone" heading="容量逼近配額" data-alert>
            已啟用的文章 TTL 與每來源上限，會在每次排程多跑最多 3 批追趕積壓；Autovacuum
            已對高寫入表調整門檻。先確認存活資料是否持續成長，不要直接執行 VACUUM FULL。
          </ob-callout>
        }
        <p class="hint" data-projection>
          @if (p.projected_days_to_quota !== null) {
            以最近 14 天平均淨成長 {{ mib(p.database_bytes_per_day) }}/日估算，約
            {{ p.projected_days_to_quota | number: '1.0-0' }} 天後達到配額（平均值，不是預測保證）。
          } @else if (p.database_bytes_per_day !== null) {
            最近 14 天資料庫平均淨成長 {{ mib(p.database_bytes_per_day) }}/日，沒有逼近配額的趨勢。
          } @else {
            容量歷史不足 24 小時，尚無法估算成長。
          }
        </p>
        <p class="hint">
          DELETE 與正文縮減後，一般 VACUUM／Autovacuum 把空間回收為表內可重用，檔案大小不一定下降；
          資料庫大小沒變小不代表 VACUUM 失敗。
        </p>
        @if (!p.direct_connection) {
          <p class="hint" data-no-dsn>未設定 DATABASE_URL：只能檢視統計，無法量測或執行 VACUUM。</p>
        }
        <ul class="tables">
          @for (t of p.tables; track t.name) {
            <li [attr.data-table]="t.name">
              <strong>{{ t.name }}</strong>
              <span>{{ mib(t.total_bytes) }}（索引 {{ mib(t.index_bytes) }}）</span>
              <span class="hint">
                dead tuples {{ count(t.n_dead_tup) }} / 觸發門檻
                {{ count(t.vacuum_trigger_dead) }} ・{{
                  t.autovacuum_tuned ? '已調整 Autovacuum' : '資料庫預設 Autovacuum'
                }}
                ・最近 Autovacuum
                {{ t.last_autovacuum ? (t.last_autovacuum | date: 'yyyy/MM/dd HH:mm') : '—' }}（共
                {{ count(t.autovacuum_count) }} 次）
              </span>
              @if (t.free_space; as f) {
                <span class="hint" data-free>
                  可重用約 {{ mib(f.reclaimable_bytes) }}（空閒 {{ mib(f.approx_free_bytes) }}、dead
                  {{ mib(f.dead_tuple_bytes) }}，掃描 {{ f.scanned_percent | number: '1.0-0' }}%）
                </span>
              } @else if (t.free_space_error) {
                <span class="hint" data-free-error>{{ reason(t.free_space_error) }}</span>
              }
              @if (p.full_vacuum_enabled && t.full_vacuum.reasons.length) {
                <span class="hint" data-full-reasons>
                  VACUUM FULL：{{ reasons(t.full_vacuum.reasons) }}
                </span>
              }
              <span class="actions">
                <button
                  type="button"
                  class="ob-btn ob-btn--ghost ob-btn--sm"
                  [disabled]="locked() || !p.direct_connection"
                  (click)="run(t, 'vacuum')"
                >
                  VACUUM (ANALYZE)
                </button>
                @if (p.full_vacuum_enabled) {
                  <button
                    type="button"
                    class="ob-btn ob-btn--danger ob-btn--sm"
                    [disabled]="locked() || !t.full_vacuum.eligible"
                    (click)="run(t, 'vacuum_full')"
                  >
                    VACUUM FULL
                  </button>
                }
              </span>
            </li>
          }
        </ul>
        <div class="actions">
          <button
            type="button"
            class="ob-btn ob-btn--ghost ob-btn--sm"
            [disabled]="locked() || !p.direct_connection"
            (click)="load(true)"
          >
            量測可重用空間
          </button>
          <button
            type="button"
            class="ob-btn ob-btn--ghost ob-btn--sm"
            [disabled]="loading()"
            (click)="load()"
          >
            重新整理
          </button>
        </div>
        @if (refusal(); as r) {
          <p role="status" class="hint warning" data-refusal>未執行：{{ reasons(r) }}</p>
        }
        @if (p.runs.length) {
          <ul class="runs" aria-label="最近的維護作業">
            @for (r of p.runs; track r.id) {
              <li>
                <span>{{ r.started_at | date: 'yyyy/MM/dd HH:mm' }}</span>
                <strong
                  >{{ r.action === 'vacuum_full' ? 'VACUUM FULL' : 'VACUUM' }}
                  {{ r.table_name }}</strong
                >
                <span [class.warning]="r.status === 'failed' || r.status === 'interrupted'">{{
                  status(r)
                }}</span>
                @if (r.table_bytes_before !== null && r.table_bytes_after !== null) {
                  <span class="hint"
                    >{{ mib(r.table_bytes_before) }} → {{ mib(r.table_bytes_after) }}</span
                  >
                }
                @if (r.error_code) {
                  <span class="hint">{{ r.error_code }}</span>
                }
                @if (r.reasons.length) {
                  <span class="hint">{{ reasons(r.reasons) }}</span>
                }
              </li>
            }
          </ul>
        }
      } @else {
        <p role="status">無法讀取資料庫維護狀態</p>
      }
    </ob-card>
  `,
  styles: [
    `
      :host {
        display: block;
        margin-bottom: var(--sp-5);
      }
      .hint {
        color: var(--text-dim);
        font-size: var(--text-sm);
      }
      p.hint {
        margin-top: var(--sp-2);
      }
      .warning {
        color: var(--warning-ink);
      }
      ob-callout {
        margin-top: var(--sp-3);
      }
      .tables,
      .runs {
        list-style: none;
        padding: 0;
        margin: var(--sp-3) 0 0;
        display: grid;
        gap: var(--sp-3);
      }
      .tables li,
      .runs li {
        display: flex;
        flex-wrap: wrap;
        gap: var(--sp-1) var(--sp-3);
        align-items: baseline;
      }
      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: var(--sp-2);
        margin-top: var(--sp-2);
      }
    `,
  ],
})
export class DbMaintenance implements OnInit {
  private admin = inject(AdminService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);
  protected plan = signal<MaintenancePlan | null>(null);
  protected loading = signal(false);
  protected busy = signal(false);
  protected refusal = signal<string[] | null>(null);
  protected level = computed(() => LEVEL[this.plan()?.level ?? 'ok']);
  /** No new action while one is starting, loading or still running server-side. */
  protected locked = computed(
    () => this.busy() || this.loading() || !!this.plan()?.runs.some((r) => r.status === 'running'),
  );
  protected mib = formatMiB;
  private loadSeq = 0;
  private polls = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      ++this.loadSeq;
      this.stopPolling();
    });
    this.load();
  }

  protected load(measure = false): void {
    const seq = ++this.loadSeq;
    this.loading.set(true);
    if (measure) this.refusal.set(null);
    this.admin.maintenancePlan(measure).subscribe({
      next: (plan) => {
        if (seq !== this.loadSeq) return;
        // A refresh without measuring drops an older measurement on purpose:
        // it is stale after any VACUUM, and FULL is re-measured server-side.
        this.plan.set(plan);
        this.loading.set(false);
        this.schedulePoll();
      },
      error: () => {
        if (seq !== this.loadSeq) return;
        this.loading.set(false);
        this.schedulePoll();
      },
    });
  }

  protected async run(table: MaintenanceTablePlan, action: MaintenanceAction): Promise<void> {
    if (this.locked()) return;
    this.busy.set(true);
    this.refusal.set(null);
    const full = action === 'vacuum_full';
    const ok = await this.confirm.ask(
      full
        ? {
            heading: `對 ${table.name} 執行 VACUUM FULL？`,
            body: `會重寫整張表並持有 ACCESS EXCLUSIVE 鎖，期間這張表的讀寫都會等待（最多 10 分鐘，逾時中止）。預估可回收約 ${formatMiB(table.full_vacuum.reclaimable_bytes)}；伺服器會重新量測，條件不符就拒絕。執行前請確認已備份、目前是低流量時段。`,
            confirmLabel: '執行 VACUUM FULL',
          }
        : {
            heading: `對 ${table.name} 執行 VACUUM (ANALYZE)？`,
            body: '一般 VACUUM 不鎖讀寫，把 dead tuples 回收為表內可重用空間並更新統計；檔案大小通常不會下降。',
            confirmLabel: '執行 VACUUM',
          },
    );
    if (this.destroyRef.destroyed) return;
    if (!ok) {
      this.busy.set(false);
      return;
    }
    this.admin.startMaintenance(table.name, action).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success(`${full ? 'VACUUM FULL' : 'VACUUM'} 已開始，完成後會更新紀錄`);
        this.polls = 0;
        this.load();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        const detail =
          error instanceof HttpErrorResponse && error.status === 409
            ? (error.error as { detail?: { reasons?: unknown } } | null)?.detail
            : undefined;
        const reasons = Array.isArray(detail?.reasons)
          ? detail.reasons.filter((r): r is string => typeof r === 'string')
          : [];
        if (reasons.length) this.refusal.set(reasons);
        this.load();
      },
    });
  }

  protected reason(code: string): string {
    return REASON_LABELS[code] ?? code;
  }

  protected reasons(codes: string[]): string {
    return codes.map((code) => this.reason(code)).join('；');
  }

  protected status(run: MaintenanceRun): string {
    return STATUS[run.status] ?? run.status;
  }

  protected count(value: number | null): string {
    return value === null ? '—' : value.toLocaleString('zh-TW');
  }

  private schedulePoll(): void {
    this.stopPolling();
    const running = this.plan()?.runs.some((r) => r.status === 'running');
    if (!running || this.polls >= MAX_POLLS || this.destroyRef.destroyed) return;
    this.polls++;
    this.timer = setTimeout(() => this.load(), POLL_MS);
  }

  private stopPolling(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
