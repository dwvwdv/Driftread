import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminCategories } from './admin-categories';
import { AdminService } from '../../../services/admin';
import { ConfirmService } from '../../../ui/confirm/confirm';
import { ToastService } from '../../../ui/toast/toast';

describe('AdminCategories', () => {
  function setup(confirm = true, kind: 'category' | 'tag' = 'category') {
    let items = [
      { category: '科技', count: 2 },
      { category: 'Technology', count: 1 },
    ];
    const renames: [string, string][] = [];
    const asked: { heading: string; body: string }[] = [];
    const admin = {
      categoryCounts: vi.fn(() => of({ items })),
      tagCounts: vi.fn(() => of({ items: [{ tag: '人工智慧', count: 4 }] })),
      renameTag: vi.fn(() => of({ updated: 4 })),
      renameCategory: (from: string, to: string) => {
        renames.push([from, to]);
        items = [{ category: '科技', count: 3 }];
        return of({ updated: 1 });
      },
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AdminCategories],
      providers: [
        { provide: AdminService, useValue: admin },
        {
          provide: ConfirmService,
          useValue: {
            ask: async (o: { heading: string; body: string }) => (asked.push(o), confirm),
          },
        },
        { provide: ToastService, useValue: { success: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(AdminCategories);
    fixture.componentRef.setInput('kind', kind);
    fixture.detectChanges();
    const cmp = fixture.componentInstance as unknown as {
      onToggle: (open: boolean) => void;
      rename: (row: { category: string; count: number }) => Promise<void>;
      drafts: Record<string, string>;
    };
    return { fixture, cmp, admin, renames, asked, el: fixture.nativeElement as HTMLElement };
  }

  it('loads only when opened and lists every spelling with its count', () => {
    const { fixture, cmp, admin, el } = setup();
    expect(admin.categoryCounts).not.toHaveBeenCalled();
    cmp.onToggle(true);
    fixture.detectChanges();
    const rows = [...el.querySelectorAll('[data-category-row]')].map((r) => r.textContent);
    expect(rows[0]).toContain('科技');
    expect(rows[0]).toContain('2 個來源');
    expect(rows[1]).toContain('Technology');
  });

  it('renaming onto an existing category says it merges, then reloads', async () => {
    const { fixture, cmp, renames, asked, admin, el } = setup();
    cmp.onToggle(true);
    cmp.drafts['Technology'] = '科技';
    await cmp.rename({ category: 'Technology', count: 1 });
    fixture.detectChanges();
    expect(asked[0].body).toContain('合併');
    expect(renames).toEqual([['Technology', '科技']]);
    expect(admin.categoryCounts).toHaveBeenCalledTimes(2);
    expect(el.querySelectorAll('[data-category-row]').length).toBe(1);
  });

  it('nothing changes when the rename is not confirmed', async () => {
    const { cmp, renames } = setup(false);
    cmp.onToggle(true);
    cmp.drafts['Technology'] = '';
    await cmp.rename({ category: 'Technology', count: 1 });
    expect(renames).toEqual([]);
  });
  it('the tag panel reads and renames tags', async () => {
    const { fixture, cmp, admin, el } = setup(true, 'tag');
    cmp.onToggle(true);
    fixture.detectChanges();
    expect(el.textContent).toContain('標籤整理');
    expect(el.querySelector('[data-category-row]')?.textContent).toContain('人工智慧');
    cmp.drafts['人工智慧'] = 'AI';
    await cmp.rename({ category: '人工智慧', count: 4 });
    expect(admin.renameTag).toHaveBeenCalledWith('人工智慧', 'AI');
    expect(admin.categoryCounts).not.toHaveBeenCalled();
  });
});
