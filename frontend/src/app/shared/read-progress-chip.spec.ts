import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../services/auth';
import { ReadingProgressService } from '../services/reading-progress';
import { ReadProgressChip } from './read-progress-chip';

@Component({
  imports: [ReadProgressChip],
  template: `<app-read-progress [articleId]="id()" />`,
})
class Host {
  id = signal('a');
}

describe('ReadProgressChip', () => {
  function render(session: { user: { id: string } } | null) {
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { session: () => session } },
        {
          provide: ReadingProgressService,
          useValue: { get: (owner: string | null, id: string) => (owner === 'user-1' && id === 'a' ? 0.25 : null) },
        },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return fixture;
  }

  it("shows how far the reader got in an article they left half read", () => {
    const fixture = render({ user: { id: 'user-1' } });
    expect((fixture.nativeElement as HTMLElement).textContent?.trim()).toBe('讀到 25%');
    fixture.componentInstance.id.set('b');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.ob-chip')).toBeNull();
  });

  it("shows nothing for another reader's place", () => {
    const fixture = render(null);
    expect((fixture.nativeElement as HTMLElement).querySelector('.ob-chip')).toBeNull();
  });
});
