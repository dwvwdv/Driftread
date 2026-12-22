import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ReaderTextSizeService } from '../../services/reader-text-size';

/** A−／A+ and 黑體 for the article body, shared by the reader and the offline reader. */
@Component({
  selector: 'app-text-size',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="size" role="group" aria-label="文字大小與字型">
      <button
        type="button"
        class="ob-btn ob-btn--ghost ob-btn--sm"
        aria-label="縮小文字"
        aria-keyshortcuts="-"
        title="縮小文字（-）"
        [disabled]="!size.canShrink()"
        (click)="size.shrink()"
      >
        A−
      </button>
      <button
        type="button"
        class="ob-btn ob-btn--ghost ob-btn--sm"
        aria-label="放大文字"
        aria-keyshortcuts="+"
        title="放大文字（+）"
        [disabled]="!size.canGrow()"
        (click)="size.grow()"
      >
        A+
      </button>
      <button
        type="button"
        class="ob-btn ob-btn--ghost ob-btn--sm"
        [attr.aria-pressed]="size.sans()"
        [title]="size.sans() ? '改回明體' : '改用黑體'"
        (click)="size.toggleFont()"
      >
        黑體
      </button>
    </div>
  `,
  styles: `
    :host {
      margin-left: auto;
    }
    .size {
      display: flex;
      gap: var(--sp-1);
    }
  `,
})
export class TextSize {
  protected size = inject(ReaderTextSizeService);
}
