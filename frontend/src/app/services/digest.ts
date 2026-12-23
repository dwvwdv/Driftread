import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../environments/environment';

export interface DigestItem {
  id: string;
  title: string;
  summary: string | null;
  feed_title: string | null;
  /** The source, for the link on its name; older backends omit it. */
  feed_id?: string | null;
  /** The stream time the day window is cut by; older backends omit it. */
  timeline_at?: string | null;
  published_at?: string | null;
  /** The caller's own read state; older backends omit it. */
  is_read?: boolean;
}
export interface RssLinkStatus { exists: boolean; created_at: string | null; last_used_at: string | null; }
export interface RssLinkCreated { token: string; created_at: string; }
export interface DailyDigestResult { date: string; timezone: string; items: DigestItem[]; truncated: boolean; }
@Injectable({ providedIn: 'root' })
export class DigestService {
  private http = inject(HttpClient);
  get(day: string, timezone: string) {
    return this.http.get<DailyDigestResult>(`${environment.apiUrl}/me/digest`, {
      params: new HttpParams().set('date', day).set('timezone', timezone),
    });
  }
  rss() { return this.http.get(`${environment.apiUrl}/me/rss`, { responseType: 'text' }); }
  rssLink() { return this.http.get<RssLinkStatus>(`${environment.apiUrl}/me/rss/link`); }
  createRssLink() { return this.http.post<RssLinkCreated>(`${environment.apiUrl}/me/rss/link`, {}); }
  deleteRssLink() { return this.http.delete<void>(`${environment.apiUrl}/me/rss/link`); }
  /** The address an RSS reader subscribes to; absolute, since readers live elsewhere. */
  rssLinkUrl(token: string, origin: string): string {
    const base = environment.apiUrl.startsWith('http') ? environment.apiUrl : origin + environment.apiUrl;
    return `${base}/rss/personal/${encodeURIComponent(token)}`;
  }
}
