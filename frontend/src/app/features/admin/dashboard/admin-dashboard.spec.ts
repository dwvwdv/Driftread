import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { AdminDashboard } from './admin-dashboard';
import { AdminService } from '../../../services/admin';
import { ToastService } from '../../../ui/toast/toast';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { OperationsStatus } from '../../../models';

const operations: OperationsStatus = {
  observed_at: '2026-10-08T00:00:00Z',
  stale_after_seconds: 90,
  retention_days: 30,
  workers: [],
  recent_runs: [],
  recent_failures: 0,
};

function dashboard(overrides: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({
    imports: [AdminDashboard],
    providers: [
      provideRouter([]),
      {
        provide: AdminService,
        useValue: {
          stats: () => of({ candidates_pending: 12 }),
          discoveryControl: () =>
            of({ enabled: true, deployment_enabled: true, effective_enabled: true, version: 1 }),
          listUnhealthy: () => of([]),
          operations: () => of(operations),
          starterSeeds: () => of({ feeds: 5, targets: 4, catalog_feeds: 40 }),
          ...overrides,
        },
      },
      { provide: ToastService, useValue: { success: () => {} } },
      { provide: ConfirmService, useValue: { ask: async () => true } },
    ],
  });
  const fixture = TestBed.createComponent(AdminDashboard);
  fixture.detectChanges();
  return fixture;
}

describe('AdminDashboard operational snapshots', () => {
  it('shows TTL recent results and the rolling deletion delay', () => {
    const fixture = dashboard({
      operations: () =>
        of({
          ...operations,
          latest_runs: {
            article_ttl: {
              id: 'ttl-run',
              worker_id: 'w1',
              kind: 'article_ttl',
              status: 'succeeded',
              started_at: operations.observed_at,
              finished_at: operations.observed_at,
              summary: { deleted: 21 },
              error: null,
            },
          },
          article_ttl_24h: { deleted: 42, average_delay_seconds: 5400 },
        }),
    });
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-ttl-daily]')?.textContent).toContain(
      '最近 24 小時到期排程刪除 42 篇',
    );
    expect(element.querySelector('[data-ttl-daily]')?.textContent).toContain(
      '平均在到期後 1.5 小時刪除',
    );
    expect(element.querySelector('[aria-label="各排程最近一次執行"]')?.textContent).toContain(
      'article_ttl',
    );
    // The cleanup tools moved to the storage page.
    expect(element.querySelector('app-article-ttl-control')).toBe(null);
  });

  it('says the health and discovery figures are unknown when they fail, not all clear', () => {
    const fixture = dashboard({
      stats: () => throwError(() => new Error('down')),
      listUnhealthy: () => throwError(() => new Error('down')),
    });
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('健康度狀態未知');
    expect(text).not.toContain('沒有健康度偏低的信息源');
    expect(text).toContain('發現統計未知');
  });

  it('still reports all clear when the health list loads empty', () => {
    const text = dashboard().nativeElement.textContent;
    expect(text).toContain('沒有健康度偏低的信息源');
    expect(text).not.toContain('發現統計未知');
  });

  it('shows durable queue backlog and distinguishes unresolved watchdog incidents', () => {
    const fixture = dashboard({
      operations: () =>
        of({
          ...operations,
          queue: {
            queued: 3,
            running: 1,
            dead: 2,
            succeeded: 5,
            next_available_at: operations.observed_at,
          },
          alerts: [
            {
              id: 'a1',
              worker_id: 'worker-1',
              kind: 'worker_stale',
              created_at: operations.observed_at,
              resolved_at: null,
            },
            {
              id: 'a2',
              worker_id: 'worker-2',
              kind: 'worker_stale',
              created_at: operations.observed_at,
              resolved_at: operations.observed_at,
            },
          ],
        }),
    });
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('待執行工作');
    expect(text).toContain('重試耗盡');
    expect(text).toContain('下一筆可執行時間');
    expect(text).toContain('排程器失聯');
    expect(text).toContain('已恢復');
  });
  it('labels missing heartbeats unknown', () => {
    const fixture = dashboard();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('狀態未知：尚無排程器心跳');
  });

  it('keeps discovery usable when operations fails', () => {
    const fixture = dashboard({ operations: () => throwError(() => new Error('unavailable')) });
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('排程器狀態未知');
    expect(text).toContain('待審核候選');
    expect(text).toContain('手動觸發');
  });

  it('shows stale worker and failed run', () => {
    const fixture = dashboard({
      operations: () =>
        of({
          ...operations,
          workers: [
            {
              worker_id: 'w1',
              hostname: 'worker',
              heartbeat_at: operations.observed_at,
              status: 'running',
              age_seconds: 120,
              stale: true,
            },
          ],
          recent_runs: [
            {
              id: 'r1',
              worker_id: 'w1',
              kind: 'discovery',
              status: 'interrupted',
              started_at: operations.observed_at,
              finished_at: null,
              summary: {},
              error: null,
            },
          ],
          recent_failures: 1,
        }),
    });
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('心跳過期');
    expect(text).toContain('中斷');
  });

  it('ignores an older snapshot when a manual reload overtakes it', () => {
    const responses: Subject<OperationsStatus>[] = [];
    const fixture = dashboard({
      operations: () => {
        const response = new Subject<OperationsStatus>();
        responses.push(response);
        return response;
      },
    });
    const component = fixture.componentInstance as unknown as { load: () => void };
    component.load();
    responses[1].next({ ...operations, recent_failures: 2 });
    responses[0].next({ ...operations, recent_failures: 9 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('2 輪失敗');
    expect(fixture.nativeElement.textContent).not.toContain('9 輪失敗');
  });

  it('shows the worker-reported retention state and latest retention run', () => {
    const run = {
      id: 'ret',
      worker_id: 'w1',
      kind: 'retention',
      status: 'failed',
      started_at: operations.observed_at,
      finished_at: operations.observed_at,
      summary: {},
      error: 'RuntimeError',
    };
    const fixture = dashboard({
      operations: () =>
        of({
          ...operations,
          latest_runs: { retention: run, storage: null },
          worker_config: {
            worker_id: 'w1',
            hostname: 'worker-host',
            reported_at: operations.observed_at,
            stale: false,
            status: 'running',
            config: {
              refresh_enabled: true,
              discovery_deployment_enabled: true,
              retention: {
                enabled: true,
                mode: 'apply',
                days: 30,
                batch_size: 200,
                interval_minutes: 1440,
              },
            },
          },
        }),
    });
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-retention="apply"]')?.textContent).toContain(
      '每 1440 分鐘直接縮減最多 200 篇超過 30 天',
    );
    const latest = element.querySelector('[aria-label="各排程最近一次執行"]')!.textContent!;
    expect(latest).toContain('retention');
    expect(latest).toContain('失敗');
    expect(latest).toContain('RuntimeError');
    expect(latest).toContain('30 天內沒有執行紀錄');
  });

  it('distinguishes a disabled retention scheduler from an unreported one', () => {
    const disabled = dashboard({
      operations: () =>
        of({
          ...operations,
          worker_config: {
            worker_id: 'w1',
            hostname: 'worker-host',
            reported_at: operations.observed_at,
            stale: true,
            status: 'running',
            config: {
              refresh_enabled: true,
              discovery_deployment_enabled: false,
              retention: {
                enabled: false,
                mode: 'disabled',
                days: 30,
                batch_size: 200,
                interval_minutes: 1440,
              },
            },
          },
        }),
    });
    const element: HTMLElement = disabled.nativeElement;
    expect(element.querySelector('[data-retention="disabled"]')).not.toBeNull();
    expect(element.textContent).toContain('心跳已過期');
    TestBed.resetTestingModule();
    const unknown = dashboard();
    expect(unknown.nativeElement.querySelector('[data-retention="unknown"]')).not.toBeNull();
    expect(unknown.nativeElement.querySelector('[data-retention="disabled"]')).toBeNull();
  });

  it('offers the bundled starter sources only while the catalog is nearly empty', async () => {
    expect(dashboard().nativeElement.querySelector('[data-starter-seeds]')).toBeNull();
    TestBed.resetTestingModule();
    let imported = 0;
    const fixture = dashboard({
      starterSeeds: () => of({ feeds: 5, targets: 4, catalog_feeds: imported ? 6 : 1 }),
      importStarterSeeds: () => {
        imported++;
        return of({ feeds: 5, targets: { accepted: 4, requeued: 0, skipped: 0, rejected: [] } });
      },
    });
    const card = fixture.nativeElement.querySelector('[data-starter-seeds]');
    expect(card.textContent).toContain('目前只有 1 個使用中的來源');
    await (fixture.componentInstance as unknown as { importSeeds: () => Promise<void> }).importSeeds();
    fixture.detectChanges();
    expect(imported).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('目前只有 6 個使用中的來源');
  });

  it('shows no starter card when the status cannot be read', () => {
    const fixture = dashboard({ starterSeeds: () => throwError(() => new Error('down')) });
    expect(fixture.nativeElement.querySelector('[data-starter-seeds]')).toBeNull();
  });
});
