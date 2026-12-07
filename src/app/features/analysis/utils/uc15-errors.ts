import { HttpErrorResponse } from '@angular/common/http';

/**
 * Readable text for a failed UC-15 call. Three shapes reach the browser:
 *  - UC-15's own errors: `{"error": "...", "request_id": "..."}`;
 *  - UC-15's invalid request (422): `{"error": "invalid request", "problems": [{where, problem}]}`;
 *  - the gateway's refusals (401, 403, 404, 413, 429): `{"detail": "..."}`.
 * A body that is a Blob (a failed export) is not read here; the fallback is used.
 */
export function uc15ErrorText(err: unknown, fallback = 'The compliance analysis service did not answer.'): string {
    if (!(err instanceof HttpErrorResponse)) return (err as { message?: string } | null)?.message || fallback;
    if (err.status === 0) return 'The compliance analysis service could not be reached.';
    const body = err.error as { error?: unknown; detail?: unknown; problems?: unknown } | null;
    if (body && typeof body === 'object') {
        if (Array.isArray(body.problems) && body.problems.length) {
            const parts = body.problems.map((p) => {
                const { where, problem } = (p ?? {}) as { where?: string; problem?: string };
                return where ? `${where.replace(/^body\./, '')}: ${problem ?? ''}` : String(problem ?? '');
            });
            return parts.join('; ');
        }
        if (typeof body.error === 'string' && body.error) return body.error;
        if (typeof body.detail === 'string' && body.detail) return body.detail;
    }
    if (typeof err.error === 'string' && err.error && !err.error.trimStart().startsWith('<')) return err.error;
    return `${fallback} (HTTP ${err.status})`;
}

/** UC-15's request ID from an error body, for a support message; null when there is none. */
export function uc15RequestId(err: unknown): string | null {
    const body = err instanceof HttpErrorResponse ? (err.error as { request_id?: unknown } | null) : null;
    return body && typeof body.request_id === 'string' ? body.request_id : null;
}
