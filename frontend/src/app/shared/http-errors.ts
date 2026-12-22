import { HttpErrorResponse } from '@angular/common/http';

/**
 * One entry from a FastAPI/Pydantic validation failure.
 *
 * `loc` is the path to the offending value, e.g. `['header', 'x-api-key']` for a
 * missing header or `['body', 'feeds', 0, 'title']` for a bad request body.
 */
export interface ValidationDetail {
  type?: string;
  loc?: (string | number)[];
  msg?: string;
  /** The constraint that failed, e.g. `{ max_length: 100 }`. */
  ctx?: Record<string, unknown>;
}

/**
 * Pydantic's `msg` is English ("String should have at most 100 characters").
 * The error `type` is stable, so the common ones are said in the reader's
 * language here; anything else keeps Pydantic's own text.
 */
function describe(detail: ValidationDetail): string {
  const ctx = detail.ctx ?? {};
  switch (detail.type) {
    case 'missing':
      return '必填';
    case 'string_too_short':
      return ctx['min_length'] === 1 ? '不能是空的' : `至少 ${ctx['min_length']} 個字`;
    case 'string_too_long':
      return `最多 ${ctx['max_length']} 個字`;
    case 'too_short':
      return `至少 ${ctx['min_length']} 項`;
    case 'too_long':
      return `最多 ${ctx['max_length']} 項`;
    case 'greater_than_equal':
      return `不能小於 ${ctx['ge']}`;
    case 'less_than_equal':
      return `不能大於 ${ctx['le']}`;
    case 'int_parsing':
    case 'int_from_float':
      return '必須是整數';
    case 'uuid_parsing':
    case 'uuid_type':
      return 'ID 格式不正確';
    case 'string_pattern_mismatch':
      return '格式不正確';
    case 'json_invalid':
      return '內容不是有效的 JSON';
    default:
      return detail.msg ?? '格式錯誤';
  }
}

/**
 * FastAPI's error body. `detail` is a plain string for HTTPException, but an
 * array of ValidationDetail for a 422. Typed rather than `any` so reading it
 * survives strict mode.
 */
export interface ApiError {
  /** Structured details carry a human-readable `message` (e.g. 409 with reasons). */
  detail?: string | ValidationDetail[] | { message?: unknown };
}

function validationDetails(error: unknown): ValidationDetail[] {
  if (!(error instanceof HttpErrorResponse)) return [];
  const body = error.error as ApiError | null;
  return body && Array.isArray(body.detail) ? body.detail : [];
}

/**
 * True only when a 422 is specifically about the missing X-API-Key header.
 *
 * This distinction matters: FastAPI returns 422 for *any* schema violation, so a
 * feed import whose JSON is missing a `title` produces the same status as a
 * request with no key header at all. Treating both the same would clear a
 * perfectly good key and bounce the operator to the unlock screen because they
 * pasted malformed JSON.
 */
export function isMissingApiKeyHeader(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse) || error.status !== 422) return false;

  return validationDetails(error).some((detail) => {
    const loc = (detail.loc ?? []).map((part) => String(part).toLowerCase());
    return loc.includes('header') && loc.includes('x-api-key');
  });
}

/** Renders a validation failure as something an operator can act on. */
export function validationMessage(error: unknown): string {
  const details = validationDetails(error);
  if (!details.length) return '';

  return details
    .slice(0, 3)
    .map((detail) => {
      // Drop the leading 'body'/'query' segment — it is noise for a reader.
      const field = (detail.loc ?? []).slice(1).join('.');
      const message = describe(detail);
      return field ? `${field}：${message}` : message;
    })
    .join('；');
}

/**
 * Best-effort human-readable message for a failed request.
 *
 * The backend deliberately never returns upstream exception text (docs/SECURITY.md),
 * so `detail` is a short, safe string when present. Status 0 is the case worth
 * separating: it means the request never reached the server at all.
 */
export function apiMessage(error: unknown, fallback = '請求失敗'): string {
  if (!(error instanceof HttpErrorResponse)) {
    return error instanceof Error ? error.message : fallback;
  }

  if (error.status === 0) return '無法連線到後端服務';

  const body = error.error as ApiError | string | null;
  // A bare text body is a proxy's or the framework's own page — nginx's 502
  // HTML while the API restarts, Starlette's "Internal Server Error" — never
  // something written for the reader, so it is only shown when it is short
  // plain text from a non-5xx answer.
  if (typeof body === 'string' && body.trim()) {
    const text = body.trim();
    return error.status < 500 && !text.startsWith('<') && text.length <= 200 ? text : fallback;
  }
  if (body && typeof body === 'object' && typeof body.detail === 'string') return body.detail;
  if (
    body &&
    typeof body === 'object' &&
    body.detail &&
    !Array.isArray(body.detail) &&
    typeof body.detail === 'object' &&
    typeof body.detail.message === 'string'
  )
    return body.detail.message;

  // 422 bodies carry an array rather than a string; without this the caller would
  // fall through to HttpClient's generic "Http failure response for …".
  const validation = validationMessage(error);
  if (validation) return validation;

  // HttpClient's own message ("Http failure response for <url>: 500 …") is
  // English boilerplate with the request URL in it.
  return fallback;
}

/**
 * Seconds to wait after a 429, from the Retry-After header the rate limiter sets
 * (backend/rate_limit.py).
 *
 * Same-origin in production — nginx proxies /api/ — so the header is readable
 * without any Access-Control-Expose-Headers dance.
 */
export function retryAfterSeconds(error: unknown, fallback = 30): number {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  const header = error.headers.get('Retry-After');
  const seconds = header ? Number(header) : NaN;
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : fallback;
}

export function isRateLimited(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 429;
}

/**
 * A detail page's resource is gone (404) or its id in the URL isn't one (422,
 * FastAPI's UUID validation): a retry can't help, so the page says so instead.
 */
export function isMissing(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 404 || error.status === 422);
}
