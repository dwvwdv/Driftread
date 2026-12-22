import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../services/auth';
import { AutoReadPreference } from '../../services/auto-read';
import { ReaderTextSizeService } from '../../services/reader-text-size';
import { ReadingProgressService } from '../../services/reading-progress';
import { RecentSearches } from '../../services/recent-searches';
import { ToastService } from '../../ui/toast/toast';
import { BrowserSettings } from './browser-settings';

describe('BrowserSettings', () => {
  afterEach(() => localStorage.clear());

  function setup() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [BrowserSettings],
      providers: [
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: ToastService, useValue: { info: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(BrowserSettings);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  it('changes the same auto-read and font choices the stream and reader use', () => {
    const { fixture, root } = setup();
    const [autoRead, sans] = Array.from(root.querySelectorAll('input[type=checkbox]')) as HTMLInputElement[];
    autoRead.click();
    sans.click();
    fixture.detectChanges();
    expect(TestBed.inject(AutoReadPreference).enabled()).toBe(true);
    expect(localStorage.getItem('driftread.stream.autoReadOnScroll')).toBe('1');
    expect(TestBed.inject(ReaderTextSizeService).sans()).toBe(true);
    autoRead.click();
    expect(TestBed.inject(AutoReadPreference).enabled()).toBe(false);
  });

  it('counts and clears recent searches and this reader\'s half-read places', () => {
    localStorage.setItem('driftread.search.recent', JSON.stringify(['rust']));
    const { fixture, root } = setup();
    const progress = TestBed.inject(ReadingProgressService);
    progress.save('user-1', 'a', 0.5);
    progress.save('someone-else', 'b', 0.5);
    fixture.detectChanges();
    expect(root.textContent).toContain('最近搜尋：1 筆');
    expect(root.textContent).toContain('讀到一半的位置：1 篇');

    const [clearRecent, clearProgress] = Array.from(root.querySelectorAll('.row button')) as HTMLButtonElement[];
    clearRecent.click();
    clearProgress.click();
    fixture.detectChanges();
    expect(TestBed.inject(RecentSearches).items()).toEqual([]);
    expect(progress.count('user-1')).toBe(0);
    expect(progress.count('someone-else')).toBe(1);
    expect(clearRecent.disabled && clearProgress.disabled).toBe(true);
  });
});
