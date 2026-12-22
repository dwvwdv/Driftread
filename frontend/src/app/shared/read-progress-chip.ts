import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AuthService } from '../services/auth';
import { ReadingProgressService } from '../services/reading-progress';

/**
 * 「讀到 N%」 on a list row whose article the reader left half read (see
 * ReadingProgressService), so a list shows what can be picked up again.
 * Renders nothing otherwise.
 */
@Component({
  selector: 'app-read-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  template: `@if (read(); as p) {<span class="ob-chip">讀到 {{ p * 100 | number: '1.0-0' }}%</span>}`,
  styles: [':host { display: contents; }'],
})
export class ReadProgressChip {
  readonly articleId = input.required<string>();
  private auth = inject(AuthService);
  private progress = inject(ReadingProgressService);

  protected read = computed(() =>
    this.progress.get(this.auth.session()?.user?.id ?? null, this.articleId()),
  );
}
