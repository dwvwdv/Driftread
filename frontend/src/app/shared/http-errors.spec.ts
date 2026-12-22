import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import {
  apiMessage,
  isMissing,
  isMissingApiKeyHeader,
  isRateLimited,
  retryAfterSeconds,
  validationMessage,
} from './http-errors';

const err = (init: { status: number; error?: unknown; headers?: Record<string, string> }) =>
  new HttpErrorResponse({
    status: init.status,
    error: init.error,
    headers: new HttpHeaders(init.headers ?? {}),
  });

describe('isMissingApiKeyHeader', () => {
  // FastAPI answers 422 for a missing required Header(...) and for any schema
  // violation alike. Telling them apart is what stops a malformed JSON import
  // from clearing a perfectly valid admin key.
  const missingHeader = {
    detail: [{ type: 'missing', loc: ['header', 'x-api-key'], msg: 'Field required' }],
  };

  const badBody = {
    detail: [{ type: 'missing', loc: ['body', 'feeds', 0, 'title'], msg: 'Field required' }],
  };

  it('recognises a missing X-API-Key header', () => {
    expect(isMissingApiKeyHeader(err({ status: 422, error: missingHeader }))).toBe(true);
  });

  it('does NOT treat a schema-invalid request body as an auth failure', () => {
    expect(isMissingApiKeyHeader(err({ status: 422, error: badBody }))).toBe(false);
  });

  it('matches the header name case-insensitively', () => {
    const upper = { detail: [{ loc: ['header', 'X-API-Key'], msg: 'Field required' }] };
    expect(isMissingApiKeyHeader(err({ status: 422, error: upper }))).toBe(true);
  });

  it('ignores non-422 statuses even if the body mentions the header', () => {
    expect(isMissingApiKeyHeader(err({ status: 403, error: missingHeader }))).toBe(false);
  });

  it('survives a 422 with an unexpected body shape', () => {
    expect(isMissingApiKeyHeader(err({ status: 422, error: null }))).toBe(false);
    expect(isMissingApiKeyHeader(err({ status: 422, error: { detail: 'plain string' } }))).toBe(
      false,
    );
    expect(isMissingApiKeyHeader(err({ status: 422, error: { detail: [{}] } }))).toBe(false);
  });
});

describe('validationMessage', () => {
  it('names the offending field without the leading body/query segment', () => {
    const error = err({
      status: 422,
      error: { detail: [{ loc: ['body', 'feeds', 0, 'title'], msg: 'Field required' }] },
    });
    expect(validationMessage(error)).toBe('feeds.0.title：Field required');
  });

  it('returns empty for a non-validation error', () => {
    expect(validationMessage(err({ status: 500, error: { detail: 'boom' } }))).toBe('');
  });
});

describe('apiMessage', () => {
  it('separates "never reached the server" from a server-side failure', () => {
    expect(apiMessage(err({ status: 0 }))).toBe('無法連線到後端服務');
  });

  it('prefers the backend detail string', () => {
    expect(apiMessage(err({ status: 502, error: { detail: 'Failed to fetch feed' } }))).toBe(
      'Failed to fetch feed',
    );
  });

  it('uses the message of a structured detail', () => {
    const error = err({
      status: 409,
      error: { detail: { message: '未達 VACUUM FULL 執行條件', reasons: ['cooldown'] } },
    });
    expect(apiMessage(error)).toBe('未達 VACUUM FULL 執行條件');
    expect(apiMessage(err({ status: 409, error: { detail: { code: 'x' } } }), 'fb')).not.toBe(
      '[object Object]',
    );
  });

  it('never shows a proxy or framework page, or HttpClient boilerplate', () => {
    const nginx = '<html><head><title>502 Bad Gateway</title></head><body>nginx</body></html>';
    expect(apiMessage(err({ status: 502, error: nginx }), '訂閱失敗')).toBe('訂閱失敗');
    expect(apiMessage(err({ status: 500, error: 'Internal Server Error' }), '訂閱失敗')).toBe('訂閱失敗');
    expect(apiMessage(err({ status: 404, error: '<!doctype html><p>Not Found</p>' }), 'fb')).toBe('fb');
    expect(apiMessage(err({ status: 500 }), '儲存失敗')).toBe('儲存失敗');
    expect(apiMessage(err({ status: 400, error: '格式錯誤' }), 'fb')).toBe('格式錯誤');
  });

  it('says common validation failures in the reader\'s language, keeping the rest', () => {
    const error = err({
      status: 422,
      error: {
        detail: [
          { type: 'string_too_long', loc: ['body', 'name'], msg: 'String should have at most 100 characters', ctx: { max_length: 100 } },
          { type: 'string_too_short', loc: ['body', 'keyword'], msg: 'String should have at least 1 character', ctx: { min_length: 1 } },
          { type: 'missing', loc: ['body', 'url'], msg: 'Field required' },
        ],
      },
    });
    expect(apiMessage(error)).toBe('name：最多 100 個字；keyword：不能是空的；url：必填');
    const other = err({ status: 422, error: { detail: [{ type: 'new_kind', loc: ['body', 'x'], msg: 'Something else' }] } });
    expect(apiMessage(other)).toBe('x：Something else');
  });

  it('falls back to the validation summary rather than HttpClient boilerplate', () => {
    const error = err({
      status: 422,
      error: { detail: [{ loc: ['body', 'url'], msg: 'Input should be a valid URL' }] },
    });
    expect(apiMessage(error)).toBe('url：Input should be a valid URL');
  });
});

describe('rate limiting', () => {
  it('detects 429', () => {
    expect(isRateLimited(err({ status: 429 }))).toBe(true);
    expect(isRateLimited(err({ status: 500 }))).toBe(false);
  });

  it('reads Retry-After', () => {
    expect(retryAfterSeconds(err({ status: 429, headers: { 'Retry-After': '42' } }))).toBe(42);
  });

  it('falls back when Retry-After is absent or nonsense', () => {
    expect(retryAfterSeconds(err({ status: 429 }), 30)).toBe(30);
    expect(retryAfterSeconds(err({ status: 429, headers: { 'Retry-After': 'soon' } }), 30)).toBe(
      30,
    );
  });
});

describe('isMissing', () => {
  it('is true only for 404 and 422 HTTP errors', () => {
    expect(isMissing(err({ status: 404 }))).toBe(true);
    expect(isMissing(err({ status: 422 }))).toBe(true);
    expect(isMissing(err({ status: 500 }))).toBe(false);
    expect(isMissing(err({ status: 0 }))).toBe(false);
    expect(isMissing(new Error('404'))).toBe(false);
  });
});
