import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { AdminStorage } from './admin-storage';
import { AdminService } from '../../../services/admin';
import { ToastService } from '../../../ui/toast/toast';
import { ArticleStorageStats, OperationsStatus, StorageHistory } from '../../../models';

const storage: ArticleStorageStats = {
  article_count: 100,
  full_content_count: 60,
  summary_only_count: 40,
  pending_discovery_count: 10,
  compacted_count: 20,
  table_bytes: 1048576,
  index_bytes: 1048576,
  total_bytes: 2097152,
  database_bytes: 3145728,
};
const operations: OperationsStatus = {
  observed_at: '2026-10-08T00:00:00Z',
  stale_after_seconds: 90,
  retention_days: 30,
  workers: [],
  recent_runs: [],
  recent_failures: 0,
};

function page(overrides: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({
    imports: [AdminStorage],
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
          storageStats: () => of(storage),
          storageHistory: () =>
            of({
              observed_at: operations.observed_at,
              retention_days: 90,
              points: [],
              growth: null,
            }),
          ingestActivity: () => throwError(() => new Error('not under test')),
          tableStorage: () => throwError(() => new Error('not under test')),
          globalSettings: () => throwError(() => new Error('not under test')),
          maintenancePlan: () => throwError(() => new Error('not under test')),
          ...overrides,
        },
      },
      { provide: ToastService, useValue: {} },
    ],
  });
  const fixture = TestBed.createComponent(AdminStorage);
  fixture.detectChanges();
  return fixture;
}

describe('AdminStorage', () => {
  it('shows known empty history and distinguishes insufficient samples', () => {
    const fixture = page();
    expect(fixture.nativeElement.textContent).toContain('尚無每日容量紀錄');
    const component = fixture.componentInstance as unknown as {
      history: { set: (h: StorageHistory) => void };
    };
    component.history.set({
      observed_at: operations.observed_at,
      retention_days: 90,
      points: [{ ...storage, snapshot_date: '2026-10-08', observed_at: operations.observed_at }],
      growth: null,
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('至少需要兩筆跨 24 小時');
    expect(fixture.nativeElement.querySelector('table').textContent).toContain('100');
  });

  it('shows signed growth and its actual observation period', () => {
    const fixture = page({
      storageHistory: () =>
        of({
          observed_at: operations.observed_at,
          retention_days: 90,
          points: [
            { ...storage, snapshot_date: '2026-10-08', observed_at: operations.observed_at },
          ],
          growth: {
            start_at: '2026-10-04T00:00:00Z',
            end_at: operations.observed_at,
            elapsed_days: 4,
            article_count_per_day: 25,
            table_bytes_per_day: -1048576,
            index_bytes_per_day: 0,
            total_bytes_per_day: -1048576,
            database_bytes_per_day: 2097152,
          },
        }),
    });
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('跨 4.0 天');
    expect(text).toContain('-1.0 MiB');
    expect(text).toContain('+2.0 MiB');
  });

  it('keeps current storage usable if history cannot be loaded', () => {
    const fixture = page({
      storageHistory: () => throwError(() => new Error('missing migration')),
    });
    expect(fixture.nativeElement.textContent).toContain('容量歷史未知');
    expect(fixture.nativeElement.textContent).toContain('2.0 MiB');
  });

  it('ignores stale history success and error after a reload', () => {
    const responses: Subject<StorageHistory>[] = [];
    const fixture = page({
      storageHistory: () => {
        const response = new Subject<StorageHistory>();
        responses.push(response);
        return response;
      },
    });
    (fixture.componentInstance as unknown as { load: () => void }).load();
    responses[1].next({
      observed_at: operations.observed_at,
      retention_days: 90,
      points: [{ ...storage, snapshot_date: '2026-10-08', observed_at: operations.observed_at }],
      growth: null,
    });
    responses[0].error(new Error('old request'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('至少需要兩筆');
    expect(fixture.nativeElement.textContent).not.toContain('容量歷史未知');
  });
  it('reloads the storage insights panel with the page refresh', () => {
    let calls = 0;
    const fixture = page({
      ingestActivity: () => {
        calls++;
        return throwError(() => new Error('unavailable'));
      },
    });
    expect(calls).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('來源入庫量未知');
    expect(fixture.nativeElement.textContent).toContain('2.0 MiB');
    (fixture.componentInstance as unknown as { load: () => void }).load();
    expect(calls).toBe(2);
  });

  it('says storage is unknown when the snapshot fails, and keeps the cleanup tools', () => {
    const fixture = page({ storageStats: () => throwError(() => new Error('unavailable')) });
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('儲存量未知');
    expect(element.querySelector('app-article-cap-control')).not.toBe(null);
    expect(element.querySelector('app-article-ttl-control')).not.toBe(null);
    expect(element.querySelector('app-db-maintenance')).not.toBe(null);
  });
});
