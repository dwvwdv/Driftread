import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { DbMaintenance, POLL_MS } from './db-maintenance';
import { AdminService } from '../../../services/admin';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { ToastService } from '../../../ui/toast/toast';
import {
  MaintenanceAction,
  MaintenancePlan,
  MaintenanceRun,
  MaintenanceTablePlan,
} from '../../../models';

const MB = 1024 * 1024;

function table(overrides: Partial<MaintenanceTablePlan> = {}): MaintenanceTablePlan {
  return {
    name: 'articles',
    total_bytes: 200 * MB,
    index_bytes: 20 * MB,
    n_live_tup: 30000,
    n_dead_tup: 1200,
    vacuum_trigger_dead: 2000,
    autovacuum_tuned: true,
    last_vacuum: null,
    last_autovacuum: '2026-12-09T00:00:00Z',
    autovacuum_count: 7,
    free_space: null,
    free_space_error: null,
    full_vacuum: {
      eligible: false,
      reasons: ['free_space_unmeasured'],
      reclaimable_bytes: null,
      required_headroom_bytes: null,
      available_headroom_bytes: 200 * MB,
    },
    ...overrides,
  };
}

function run(overrides: Partial<MaintenanceRun> = {}): MaintenanceRun {
  return {
    id: 'r1',
    table_name: 'articles',
    action: 'vacuum',
    status: 'succeeded',
    reasons: [],
    table_bytes_before: 200 * MB,
    table_bytes_after: 200 * MB,
    database_bytes_before: null,
    database_bytes_after: null,
    error_code: null,
    started_at: '2026-12-10T00:00:00Z',
    finished_at: '2026-12-10T00:01:00Z',
    ...overrides,
  };
}

function plan(overrides: Partial<MaintenancePlan> = {}): MaintenancePlan {
  return {
    observed_at: '2026-12-10T00:00:00Z',
    database_bytes: 300 * MB,
    quota_bytes: 500 * MB,
    usage_ratio: 0.6,
    level: 'ok',
    database_bytes_per_day: 10 * MB,
    projected_days_to_quota: 20,
    direct_connection: true,
    full_vacuum_enabled: false,
    free_space_measured: false,
    tables: [table()],
    runs: [],
    ...overrides,
  };
}

function setup(
  options: {
    plans?: (measure: boolean) => Observable<MaintenancePlan>;
    start?: () => Observable<MaintenanceRun>;
    confirm?: boolean;
  } = {},
) {
  const loads: boolean[] = [];
  const starts: { table: string; action: MaintenanceAction }[] = [];
  const asks: { heading: string }[] = [];
  TestBed.configureTestingModule({
    imports: [DbMaintenance],
    providers: [
      {
        provide: AdminService,
        useValue: {
          maintenancePlan: (measure = false) => {
            loads.push(measure);
            return options.plans ? options.plans(measure) : of(plan());
          },
          startMaintenance: (t: string, action: MaintenanceAction) => {
            starts.push({ table: t, action });
            return options.start ? options.start() : of(run({ status: 'running' }));
          },
        },
      },
      {
        provide: ConfirmService,
        useValue: {
          ask: (o: { heading: string }) => {
            asks.push(o);
            return Promise.resolve(options.confirm ?? true);
          },
        },
      },
      { provide: ToastService, useValue: { success: vi.fn(), warning: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(DbMaintenance);
  fixture.detectChanges();
  const el: HTMLElement = fixture.nativeElement;
  const button = (label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as
      | HTMLButtonElement
      | undefined;
  return { fixture, el, loads, starts, asks, button };
}

describe('DbMaintenance', () => {
  afterEach(() => vi.useRealTimers());

  it('shows capacity, projection and per-table Autovacuum state without measuring', () => {
    const { el, loads } = setup();
    expect(loads).toEqual([false]);
    expect(el.querySelector('[data-capacity]')?.textContent).toContain(
      '300.0 MiB / 配額 500.0 MiB',
    );
    expect(el.querySelector('[data-capacity]')?.textContent).toContain('60%');
    expect(el.querySelector('[data-projection]')?.textContent).toContain('約 20 天後達到配額');
    expect(el.querySelector('[data-alert]')).toBe(null);
    const row = el.querySelector('[data-table="articles"]')?.textContent ?? '';
    expect(row).toContain('觸發門檻 2,000');
    expect(row).toContain('已調整 Autovacuum');
  });

  it('alerts near the quota and explains catch-up instead of VACUUM FULL', () => {
    const { el } = setup({ plans: () => of(plan({ level: 'critical', usage_ratio: 0.92 })) });
    expect(el.querySelector('[data-capacity]')?.textContent).toContain('已達 90%');
    expect(el.querySelector('[data-alert]')?.textContent).toContain('多跑最多 3 批');
  });

  it('hides VACUUM FULL unless enabled and disables it until eligible', () => {
    const disabled = setup();
    expect(disabled.button('VACUUM FULL')).toBeUndefined();
    TestBed.resetTestingModule();
    const enabled = setup({ plans: () => of(plan({ full_vacuum_enabled: true })) });
    expect(enabled.button('VACUUM FULL')?.disabled).toBe(true);
    expect(enabled.el.querySelector('[data-full-reasons]')?.textContent).toContain(
      '尚未量測可重用空間',
    );
  });

  it('measures on demand and shows reclaimable space or the reason it is unavailable', () => {
    const measured = plan({
      free_space_measured: true,
      full_vacuum_enabled: true,
      tables: [
        table({
          free_space: {
            approx_free_bytes: 90 * MB,
            dead_tuple_bytes: 10 * MB,
            scanned_percent: 12,
            reclaimable_bytes: 100 * MB,
          },
          full_vacuum: {
            eligible: true,
            reasons: [],
            reclaimable_bytes: 100 * MB,
            required_headroom_bytes: 120 * MB,
            available_headroom_bytes: 200 * MB,
          },
        }),
        table({ name: 'article_revisions', free_space_error: 'pgstattuple_missing' }),
      ],
    });
    const { el, fixture, loads, button } = setup({
      plans: (measure) => of(measure ? measured : plan()),
    });
    button('量測可重用空間')?.click();
    fixture.detectChanges();
    expect(loads).toEqual([false, true]);
    expect(el.querySelector('[data-free]')?.textContent).toContain('可重用約 100.0 MiB');
    expect(el.querySelector('[data-free-error]')?.textContent).toContain('未安裝 pgstattuple');
    expect(button('VACUUM FULL')?.disabled).toBe(false);
  });

  it('confirms, starts a run and polls until it finishes', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const { fixture, el, starts, asks, loads, button } = setup({
      plans: () => {
        calls++;
        if (calls === 1) return of(plan());
        if (calls === 2) return of(plan({ runs: [run({ status: 'running', finished_at: null })] }));
        return of(plan({ runs: [run()] }));
      },
    });
    button('VACUUM (ANALYZE)')?.click();
    await vi.waitFor(() => expect(starts).toEqual([{ table: 'articles', action: 'vacuum' }]));
    fixture.detectChanges();
    expect(asks[0].heading).toContain('VACUUM (ANALYZE)');
    // While running, every action is locked.
    expect(button('VACUUM (ANALYZE)')?.disabled).toBe(true);
    expect(el.textContent).toContain('執行中');
    vi.advanceTimersByTime(POLL_MS);
    fixture.detectChanges();
    expect(loads.length).toBe(3);
    expect(el.textContent).toContain('完成');
    vi.advanceTimersByTime(POLL_MS * 3);
    expect(loads.length).toBe(3);
  });

  it('does nothing when the confirmation is declined', async () => {
    const { starts, button, fixture } = setup({ confirm: false });
    button('VACUUM (ANALYZE)')?.click();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    expect(starts).toEqual([]);
    expect(button('VACUUM (ANALYZE)')?.disabled).toBe(false);
  });

  it('shows the server refusal reasons of a 409', async () => {
    const refusal = new HttpErrorResponse({
      status: 409,
      error: { detail: { message: 'x', reasons: ['cooldown', 'insufficient_headroom'] } },
    });
    const { fixture, el, button } = setup({
      plans: () =>
        of(
          plan({
            full_vacuum_enabled: true,
            tables: [
              table({ full_vacuum: { ...table().full_vacuum, eligible: true, reasons: [] } }),
            ],
          }),
        ),
      start: () => throwError(() => refusal),
    });
    button('VACUUM FULL')?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-refusal]')?.textContent).toContain('24 小時內已對此表執行過');
    });
    expect(el.querySelector('[data-refusal]')?.textContent).toContain('配額餘裕不足');
  });

  it('explains that statistics are read-only without DATABASE_URL', () => {
    const { el, button } = setup({ plans: () => of(plan({ direct_connection: false })) });
    expect(el.querySelector('[data-no-dsn]')).not.toBe(null);
    expect(button('VACUUM (ANALYZE)')?.disabled).toBe(true);
    expect(button('量測可重用空間')?.disabled).toBe(true);
  });
});
