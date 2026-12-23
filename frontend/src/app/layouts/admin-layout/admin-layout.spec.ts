import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AdminLayout } from './admin-layout';
import { Observable, of } from 'rxjs';
import { ManageSessionService } from '../../services/manage-session';
import { AdminService, ReviewQueueCounts } from '../../services/admin';
import { ToastService } from '../../ui/toast/toast';

describe('AdminLayout navigation', () => {
  function render(queue: () => Observable<ReviewQueueCounts | null> = () => of(null)) {
    TestBed.configureTestingModule({
      imports: [AdminLayout],
      providers: [
        provideRouter([]),
        { provide: ManageSessionService, useValue: { logout: () => Promise.resolve() } },
        { provide: ToastService, useValue: {} },
        { provide: AdminService, useValue: { reviewQueue: queue } },
      ],
    });
    const fixture = TestBed.createComponent(AdminLayout);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('groups the pages under named sections', () => {
    const element = render();
    const groups = Array.from(element.querySelectorAll('[role="group"]'));
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual([
      '狀態',
      '信息源',
      '探索',
      '設定',
    ]);
    expect(groups[0].textContent).toContain('儲存與容量');
    expect(groups[3].textContent).toContain('執行設定');
  });

  it('links every page once', () => {
    const element = render();
    const links = Array.from(element.querySelectorAll('.items a')).map((a) =>
      a.getAttribute('href'),
    );
    expect(links.length).toBe(13);
    expect(new Set(links).size).toBe(13);
  });

  it('shows the review queue count on the candidates link without adding to its name visibly', async () => {
    const element = render(() => of({ pending: 44, awaiting: 3, held: 0 }));
    await TestBed.inject(Router).navigateByUrl('/');
    TestBed.tick();
    const link = Array.from(element.querySelectorAll('.items a')).find((a) =>
      a.textContent?.includes('候選審核'),
    )!;
    expect(link.querySelector('.badge [aria-hidden="true"]')?.textContent).toBe('44');
    expect(link.textContent).toContain('待審核 44 項，其中 3 項待複審');
    expect(element.querySelectorAll('.badge').length).toBe(1);
  });

  it('shows no badge when the queue is empty or cannot be read', async () => {
    for (const counts of [{ pending: 0, awaiting: 0, held: 2 }, null]) {
      TestBed.resetTestingModule();
      const element = render(() => of(counts));
      await TestBed.inject(Router).navigateByUrl('/');
      TestBed.tick();
      expect(element.querySelector('.badge')).toBeNull();
    }
  });
});
