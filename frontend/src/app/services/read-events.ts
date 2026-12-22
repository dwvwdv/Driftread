import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

export interface ReadChange {
  articleIds: readonly string[];
  isRead: boolean;
}

/**
 * Read and unread writes made outside 我的閱讀 (每日閱讀, a source page, the
 * reader on an article the stream doesn't hold), announced after the server
 * confirmed them. ReadingStreamService listens, so the rows it keeps and the
 * unread count in the nav follow without each page depending on it.
 */
@Injectable({ providedIn: 'root' })
export class ReadEvents {
  private changes$ = new Subject<ReadChange>();
  readonly changes = this.changes$.asObservable();

  announce(articleIds: readonly string[], isRead: boolean): void {
    if (articleIds.length) this.changes$.next({ articleIds, isRead });
  }
}
