import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  BookmarkMembership,
  BookmarkState,
  PaginatedBookmarks,
  BookmarkType,
  DuplicateSubscription,
  FeedFeedback,
  FeedFeedbackType,
  MarkAllReadRequest,
  MarkAllReadResult,
  MuteKeyword,
  OpmlImportResult,
  PaginatedReads,
  PaginatedStream,
  PersonalHeatSnapshot,
  SubscribedFeed,
  UNFILED_FOLDER,
  UnreadSummary,
  UserFolder,
  UserPreferences,
} from '../models';

@Injectable({ providedIn: 'root' })
export class MeService {
  private http = inject(HttpClient);
  private base = environment.apiUrl;

  listSubscriptions(): Observable<SubscribedFeed[]> {
    return this.http.get<SubscribedFeed[]>(`${this.base}/me/feeds`);
  }

  subscribe(feedId: string): Observable<void> {
    return this.http.post<void>(`${this.base}/me/feeds/${feedId}`, {});
  }

  unsubscribe(feedId: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/me/feeds/${feedId}`);
  }

  /** `customTitle` null/blank clears it — same "no custom title" contract as
   * the backend's own normalization, see routers/me.py::update_subscription. */
  updateSubscription(feedId: string, customTitle: string | null): Observable<void> {
    return this.http.patch<void>(`${this.base}/me/feeds/${feedId}`, {
      custom_title: customTitle,
    });
  }

  /** Sent as its own request, deliberately never combined with
   * updateSubscription's custom_title body: the backend only applies fields
   * that are actually present in the PATCH body, so toggling mute must not
   * risk resending (and thus re-asserting) whatever custom_title happens to
   * be in memory here at the same time. */
  setMuted(feedId: string, muted: boolean): Observable<void> {
    return this.http.patch<void>(`${this.base}/me/feeds/${feedId}`, { muted });
  }

  /** Moves the subscription into one of the caller's folders, or back to
   * 未分類 with null. Sent on its own for the same reason as setMuted. */
  setFolder(feedId: string, folderId: string | null): Observable<void> {
    return this.http.patch<void>(`${this.base}/me/feeds/${feedId}`, { folder_id: folderId });
  }

  /** Pairs of the caller's subscriptions that carry the same posts. */
  listDuplicateFeeds(): Observable<DuplicateSubscription[]> {
    return this.http.get<DuplicateSubscription[]>(`${this.base}/me/duplicate-feeds`);
  }

  listMuteKeywords(): Observable<MuteKeyword[]> {
    return this.http.get<MuteKeyword[]>(`${this.base}/me/mute-keywords`);
  }

  addMuteKeyword(keyword: string): Observable<MuteKeyword> {
    return this.http.post<MuteKeyword>(`${this.base}/me/mute-keywords`, { keyword });
  }

  removeMuteKeyword(keywordId: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/me/mute-keywords/${keywordId}`);
  }

  listFolders(): Observable<UserFolder[]> {
    return this.http.get<UserFolder[]>(`${this.base}/me/folders`);
  }

  createFolder(name: string): Observable<UserFolder> {
    return this.http.post<UserFolder>(`${this.base}/me/folders`, { name });
  }

  renameFolder(folderId: string, name: string): Observable<UserFolder> {
    return this.http.patch<UserFolder>(`${this.base}/me/folders/${folderId}`, { name });
  }

  /** The caller's whole folder list in its new order. */
  reorderFolders(folderIds: string[]): Observable<UserFolder[]> {
    return this.http.put<UserFolder[]>(`${this.base}/me/folders/order`, { folder_ids: folderIds });
  }

  /** Deletes the folder only; its subscriptions go back to 未分類. */
  deleteFolder(folderId: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/me/folders/${folderId}`);
  }

  markRead(articleId: string): Observable<void> {
    return this.http.post<void>(`${this.base}/me/articles/${articleId}/read`, {});
  }

  markUnread(articleId: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/me/articles/${articleId}/read`);
  }

  markAllRead(body: MarkAllReadRequest): Observable<MarkAllReadResult> {
    return this.http.post<MarkAllReadResult>(`${this.base}/me/reads/mark-all`, body);
  }

  listReads(cursor?: string, limit = 100): Observable<PaginatedReads> {
    let params = new HttpParams().set('limit', limit);
    if (cursor) {
      params = params.set('cursor', cursor);
    }
    return this.http.get<PaginatedReads>(`${this.base}/me/reads`, { params });
  }

  /**
   * The aggregated article stream (TODO.md "我的閱讀流"): every article from
   * every feed the caller is subscribed to, cursor-paginated and sorted by
   * publish date, with `feed_id` / `unread_only` filters and each row's read
   * state joined in.
   */
  getStream(options: {
    cursor?: string | null;
    limit?: number;
    feedId?: string | null;
    /** One of the caller's folder ids, or UNFILED_FOLDER for 未分類. */
    folder?: string | null;
    unreadOnly?: boolean;
  }): Observable<PaginatedStream> {
    let params = new HttpParams().set('limit', options.limit ?? 30);
    if (options.cursor) params = params.set('cursor', options.cursor);
    if (options.feedId) params = params.set('feed_id', options.feedId);
    if (options.folder === UNFILED_FOLDER) params = params.set('unfiled', true);
    else if (options.folder) params = params.set('folder_id', options.folder);
    if (options.unreadOnly) params = params.set('unread_only', true);
    return this.http.get<PaginatedStream>(`${this.base}/me/stream`, { params });
  }

  getUnreadCounts(): Observable<UnreadSummary> {
    return this.http.get<UnreadSummary>(`${this.base}/me/stream/unread-counts`);
  }

  getPersonalHeat(options: {
    feedId?: string | null;
    unreadOnly?: boolean;
  }): Observable<PersonalHeatSnapshot> {
    let params = new HttpParams().set('limit', 100);
    if (options.feedId) params = params.set('feed_id', options.feedId);
    if (options.unreadOnly) params = params.set('unread_only', true);
    return this.http.get<PersonalHeatSnapshot>(`${this.base}/me/personal-heat`, { params });
  }

  listBookmarksPage(
    bookmarkType: BookmarkType,
    cursor: string | null = null,
    limit = 50,
  ): Observable<PaginatedBookmarks> {
    let params = new HttpParams().set('bookmark_type', bookmarkType).set('limit', limit);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<PaginatedBookmarks>(`${this.base}/me/bookmarks/page`, { params });
  }

  /** Bookmark membership for up to 200 article ids (one list page). */
  bookmarkLookup(articleIds: readonly string[]): Observable<BookmarkMembership> {
    return this.http.post<BookmarkMembership>(`${this.base}/me/bookmarks/lookup`, {
      article_ids: articleIds,
    });
  }

  bookmarkState(articleId: string): Observable<BookmarkState> {
    return this.http.get<BookmarkState>(`${this.base}/me/articles/${articleId}/bookmarks`);
  }

  addBookmark(articleId: string, bookmarkType: BookmarkType): Observable<void> {
    return this.http.post<void>(`${this.base}/me/bookmarks`, {
      article_id: articleId,
      bookmark_type: bookmarkType,
    });
  }

  /** Removes the caller's bookmarks of this kind whose articles they have read. */
  removeReadBookmarks(bookmarkType: BookmarkType): Observable<{ removed: number }> {
    const params = new HttpParams().set('bookmark_type', bookmarkType);
    return this.http.post<{ removed: number }>(`${this.base}/me/bookmarks/remove-read`, {}, { params });
  }

  removeBookmark(articleId: string, bookmarkType: BookmarkType): Observable<void> {
    const params = new HttpParams().set('bookmark_type', bookmarkType);
    return this.http.delete<void>(`${this.base}/me/bookmarks/${articleId}`, { params });
  }

  listFeedFeedback(): Observable<FeedFeedback[]> {
    return this.http.get<FeedFeedback[]>(`${this.base}/me/feed-feedback`);
  }

  setFeedFeedback(feedId: string, feedbackType: FeedFeedbackType): Observable<void> {
    return this.http.put<void>(`${this.base}/me/feed-feedback/${feedId}`, {
      feedback_type: feedbackType,
    });
  }

  clearFeedFeedback(feedId: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/me/feed-feedback/${feedId}`);
  }

  getPreferences(): Observable<UserPreferences> {
    return this.http.get<UserPreferences>(`${this.base}/me/preferences`);
  }

  updatePreferences(prefs: UserPreferences): Observable<UserPreferences> {
    return this.http.put<UserPreferences>(`${this.base}/me/preferences`, prefs);
  }

  importOpml(file: File): Observable<OpmlImportResult> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<OpmlImportResult>(`${this.base}/me/import/opml`, form);
  }

  /**
   * Downloads the subscription OPML.
   *
   * This used to be `exportOpmlUrl()`, a plain string dropped into an
   * `<a [href]>`. Following that link is a browser navigation, not an HttpClient
   * request, so the auth interceptor never saw it and no Authorization header was
   * sent — while GET /api/me/export/opml requires a JWT. The export therefore
   * 401'd for every user, every time.
   *
   * Going through HttpClient gets the token attached; the caller turns the blob
   * into a download.
   */
  exportOpml(): Observable<Blob> {
    return this.http.get(`${this.base}/me/export/opml`, { responseType: 'blob' });
  }
}
