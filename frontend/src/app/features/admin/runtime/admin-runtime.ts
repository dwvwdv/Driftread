import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminService, RuntimeKnob } from '../../../services/admin';
import { ObCard } from '../../../ui/card/card';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { ObPageHeader } from '../../../ui/page-header/page-header';
import { ObError, ObLoading } from '../../../ui/state/state';
import { ToastService } from '../../../ui/toast/toast';

const KEY = 'runtime.overrides';
/** Turning these on deletes or rewrites data, so it asks first. */
const DESTRUCTIVE = new Set(['ARTICLE_RETENTION_ENABLED', 'DB_VACUUM_FULL_ENABLED']);

type Value = number | boolean | string;

/**
 * Environment knobs an administrator can change here instead of in .env
 * (docs/GLOBAL_SETTINGS.md「執行設定」). An empty field means "use .env, then
 * the default"; the server validates every value again.
 */
@Component({
  selector: 'app-admin-runtime',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ObCard, ObPageHeader, ObLoading, ObError],
  template: `
    <ob-page-header
      kicker="RUNTIME"
      heading="執行設定"
      subtitle="抓取、探索、正文縮減與容量的設定，存檔後一個週期內生效，不用改 .env 或重啟"
    />
    <p class="hint">
      欄位留空就用 .env 的值，沒有設定就用預設值。這裡顯示的 .env 值來自 API 容器；worker 容器的
      .env 若不同，後台的設定兩邊都會覆寫。密鑰、資料庫連線與部署主開關
      （FEED_DISCOVERY_ENABLED）仍只在 .env。
    </p>
    @if (loading()) {
      <ob-loading label="讀取執行設定中" />
    } @else if (failed()) {
      <ob-error message="無法讀取執行設定">
        <button type="button" class="ob-btn ob-btn--ghost ob-btn--sm" (click)="load()">重試</button>
      </ob-error>
    } @else {
      <form (ngSubmit)="save()">
        @for (group of groups(); track group.label) {
          <ob-card [heading]="group.label">
            @for (knob of group.knobs; track knob.name) {
              <div class="knob" [attr.data-knob]="knob.name">
                <label [attr.for]="'knob-' + knob.name">{{ knob.label }}</label>
                @switch (knob.kind) {
                  @case ('bool') {
                    <select
                      class="ob-select"
                      [id]="'knob-' + knob.name"
                      [name]="knob.name"
                      [ngModel]="boolChoice(knob.name)"
                      (ngModelChange)="setBool(knob.name, $event)"
                    >
                      <option value="">沿用（{{ show(fallback(knob)) }}）</option>
                      <option value="true">開啟</option>
                      <option value="false">關閉</option>
                    </select>
                  }
                  @case ('str') {
                    <input
                      class="ob-input"
                      [id]="'knob-' + knob.name"
                      [name]="knob.name"
                      [attr.maxlength]="knob.max_length"
                      [placeholder]="show(fallback(knob))"
                      [ngModel]="draft()[knob.name] ?? ''"
                      (ngModelChange)="setText(knob.name, $event)"
                    />
                  }
                  @default {
                    <input
                      class="ob-input"
                      type="number"
                      [id]="'knob-' + knob.name"
                      [name]="knob.name"
                      [attr.min]="knob.minimum"
                      [attr.max]="knob.maximum"
                      [step]="knob.kind === 'int' ? 1 : 0.1"
                      [placeholder]="show(fallback(knob))"
                      [ngModel]="draft()[knob.name] ?? null"
                      (ngModelChange)="setNumber(knob.name, $event)"
                    />
                  }
                }
                <p class="meta">
                  目前生效：{{ show(knob.effective) }}（{{ source(knob) }}）
                  @if (knob.minimum !== null) {
                    · 範圍 {{ knob.minimum }}–{{ knob.maximum }}
                  }
                  · <code>{{ knob.name }}</code>
                </p>
                @if (knob.help) {
                  <p class="meta">{{ knob.help }}</p>
                }
              </div>
            }
          </ob-card>
        }
        <div class="actions">
          <button type="submit" class="ob-btn ob-btn--primary ob-btn--sm" [disabled]="busy()">
            {{ busy() ? '儲存中…' : '儲存執行設定' }}
          </button>
          <button
            type="button"
            class="ob-btn ob-btn--ghost ob-btn--sm"
            [disabled]="busy()"
            (click)="load()"
          >
            重新讀取
          </button>
        </div>
      </form>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .hint,
      .meta {
        color: var(--text-dim);
        font-size: var(--text-sm);
      }
      .hint {
        margin-bottom: var(--sp-4);
      }
      ob-card {
        display: block;
        margin-bottom: var(--sp-5);
      }
      .knob {
        display: grid;
        gap: var(--sp-1);
        padding: var(--sp-3) 0;
        border-bottom: var(--border-width) solid var(--border);
      }
      .knob:last-child {
        border-bottom: 0;
      }
      .knob .ob-input,
      .knob .ob-select {
        max-width: 22rem;
      }
      .actions {
        display: flex;
        gap: var(--sp-2);
      }
    `,
  ],
})
export class AdminRuntime implements OnInit {
  private admin = inject(AdminService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private destroyRef = inject(DestroyRef);
  protected knobs = signal<RuntimeKnob[]>([]);
  /** Override per knob; absent or null means "use .env, then the default". */
  protected draft = signal<Record<string, Value | null>>({});
  protected loading = signal(true);
  protected failed = signal(false);
  protected busy = signal(false);
  private version = 0;
  private seq = 0;

  protected groups = computed(() => {
    const groups: { label: string; knobs: RuntimeKnob[] }[] = [];
    for (const knob of this.knobs()) {
      const group = groups.find((g) => g.label === knob.group_label);
      if (group) group.knobs.push(knob);
      else groups.push({ label: knob.group_label, knobs: [knob] });
    }
    return groups;
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => ++this.seq);
    this.load();
  }

  /** keepDraft: after a failed save, show the stored values but keep the edits. */
  protected load(keepDraft = false): void {
    const seq = ++this.seq;
    this.loading.set(true);
    this.failed.set(false);
    this.admin.runtimeConfig().subscribe({
      next: (config) => {
        if (seq !== this.seq) return;
        this.knobs.set(config.knobs);
        this.version = config.version;
        if (!keepDraft) {
          this.draft.set(Object.fromEntries(config.knobs.map((k) => [k.name, k.override])));
        }
        this.loading.set(false);
      },
      error: () => {
        if (seq !== this.seq) return;
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  /** What an empty field falls back to: the environment, then the default. */
  protected fallback(knob: RuntimeKnob): Value {
    return knob.environment ?? knob.default;
  }

  protected source(knob: RuntimeKnob): string {
    if (knob.override !== null) return '後台設定';
    return knob.environment !== null ? '.env' : '預設值';
  }

  protected show(value: Value | null): string {
    if (value === true) return '開啟';
    if (value === false) return '關閉';
    return value === null || value === '' ? '未設定' : String(value);
  }

  protected boolChoice(name: string): string {
    const value = this.draft()[name];
    return value === true ? 'true' : value === false ? 'false' : '';
  }

  protected setBool(name: string, choice: string): void {
    this.set(name, choice === '' ? null : choice === 'true');
  }

  protected setNumber(name: string, value: number | null): void {
    this.set(name, value === null || Number.isNaN(value) ? null : value);
  }

  protected setText(name: string, value: string): void {
    this.set(name, value.trim() === '' ? null : value);
  }

  private set(name: string, value: Value | null): void {
    this.draft.update((draft) => ({ ...draft, [name]: value }));
  }

  protected async save(): Promise<void> {
    if (this.busy() || this.loading()) return;
    const values = Object.fromEntries(
      Object.entries(this.draft()).filter(([, value]) => value !== null && value !== undefined),
    ) as Record<string, Value>;
    const turnedOn = this.knobs().filter(
      (knob) => DESTRUCTIVE.has(knob.name) && values[knob.name] === true && knob.effective !== true,
    );
    if (turnedOn.length) {
      const ok = await this.confirm.ask({
        heading: `開啟「${turnedOn.map((k) => k.label).join('」「')}」？`,
        body: '開啟後會刪除舊文章的正文或鎖表重寫，無法還原。',
        confirmLabel: '開啟並儲存',
      });
      if (!ok || this.destroyRef.destroyed) return;
    }
    const seq = ++this.seq;
    this.busy.set(true);
    this.admin.saveGlobalSetting(KEY, { values }, this.version).subscribe({
      next: () => {
        if (seq !== this.seq) return;
        this.busy.set(false);
        this.toast.success('執行設定已儲存，一個週期內生效');
        this.load();
      },
      error: () => {
        if (seq !== this.seq) return;
        this.busy.set(false);
        // 422 (a value the server rejects) or 409 (someone saved first):
        // show what is stored now and keep this edit.
        this.load(true);
      },
    });
  }
}
