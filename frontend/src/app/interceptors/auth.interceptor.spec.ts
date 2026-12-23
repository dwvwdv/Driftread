import { HttpClient, HttpHeaders, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { AuthService, MFA_REQUIRED_DETAIL } from '../services/auth';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let http: HttpClient;
  let controller: HttpTestingController;

  let auth: { accessToken: string; mfaRequired: ReturnType<typeof signal<boolean>> };

  beforeEach(() => {
    auth = { accessToken: 'current-token', mfaRequired: signal(false) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth },
      ],
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controller.verify());

  it('attaches the current token to own API calls only', () => {
    http.get(`${environment.apiUrl}/me/feeds`).subscribe();
    http.get('https://third-party.example/feed').subscribe();
    expect(
      controller.expectOne(`${environment.apiUrl}/me/feeds`).request.headers.get('Authorization'),
    ).toBe('Bearer current-token');
    expect(
      controller.expectOne('https://third-party.example/feed').request.headers.has('Authorization'),
    ).toBe(false);
  });

  it('keeps an explicitly pinned token (offline replay for the queue owner)', () => {
    http
      .post(
        `${environment.apiUrl}/me/sync/operations`,
        {},
        {
          headers: new HttpHeaders({ Authorization: 'Bearer owner-token' }),
        },
      )
      .subscribe();
    const req = controller.expectOne(`${environment.apiUrl}/me/sync/operations`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer owner-token');
  });

  it('never adds the user token to admin API calls', () => {
    http.get(`${environment.apiUrl}/admin/feeds`).subscribe();
    expect(
      controller
        .expectOne(`${environment.apiUrl}/admin/feeds`)
        .request.headers.has('Authorization'),
    ).toBe(false);
  });

  it('notices when the API says this session still owes two-step verification', () => {
    http.get(`${environment.apiUrl}/me/feeds`).subscribe({ error: () => {} });
    controller
      .expectOne(`${environment.apiUrl}/me/feeds`)
      .flush({ detail: MFA_REQUIRED_DETAIL }, { status: 401, statusText: 'Unauthorized' });
    expect(auth.mfaRequired()).toBe(true);
  });

  it('leaves other 401 answers alone', () => {
    http.get(`${environment.apiUrl}/me/feeds`).subscribe({ error: () => {} });
    controller
      .expectOne(`${environment.apiUrl}/me/feeds`)
      .flush({ detail: 'Invalid token' }, { status: 401, statusText: 'Unauthorized' });
    expect(auth.mfaRequired()).toBe(false);
  });
});
