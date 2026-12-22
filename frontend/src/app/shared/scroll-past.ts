import { Directive, ElementRef, inject, input, OnDestroy, OnInit, output } from '@angular/core';

/**
 * Emits once when the host element, after having been on screen, leaves the
 * viewport through its top edge: the reader scrolled past it. An element that
 * was never visible (above a restored scroll position, or jumped over with
 * End) doesn't count, and neither does one leaving through the bottom when
 * the reader scrolls back up.
 *
 * Browsers without IntersectionObserver get nothing, which is the same as
 * leaving the option off.
 */
@Directive({ selector: '[appScrollPast]' })
export class ScrollPast implements OnInit, OnDestroy {
  private host = inject(ElementRef<HTMLElement>);
  private observer: IntersectionObserver | null = null;
  private seen = false;

  readonly scrolledPast = output<void>();
  /** Turns the observation off without removing the directive. */
  readonly scrollPastEnabled = input(true);

  ngOnInit(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver((entries) => {
      for (const entry of entries) this.onEntry(entry);
    });
    this.observer.observe(this.host.nativeElement);
  }

  private onEntry(entry: IntersectionObserverEntry): void {
    if (entry.isIntersecting) {
      this.seen = true;
      return;
    }
    const top = entry.rootBounds?.top ?? 0;
    if (!this.seen || entry.boundingClientRect.bottom > top) return;
    if (!this.scrollPastEnabled()) return;
    this.observer?.disconnect();
    this.observer = null;
    this.scrolledPast.emit();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }
}
