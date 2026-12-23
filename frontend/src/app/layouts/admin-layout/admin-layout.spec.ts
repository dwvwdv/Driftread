import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AdminLayout } from './admin-layout';
import { ManageSessionService } from '../../services/manage-session';
import { ToastService } from '../../ui/toast/toast';

describe('AdminLayout navigation', () => {
  function render() {
    TestBed.configureTestingModule({
      imports: [AdminLayout],
      providers: [
        provideRouter([]),
        { provide: ManageSessionService, useValue: { logout: () => Promise.resolve() } },
        { provide: ToastService, useValue: {} },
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
    expect(links.length).toBe(12);
    expect(new Set(links).size).toBe(12);
  });
});
