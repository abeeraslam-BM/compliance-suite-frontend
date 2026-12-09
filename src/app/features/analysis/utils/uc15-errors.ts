import { HttpErrorResponse } from '@angular/common/http';

/**
 * Readable text for a failed UC-15 call. Three shapes reach the browser:
 *  - UC-15's own errors: `{"error": "...", "request_id": "..."}`;
 *  - UC-15's invalid request (422): `{"error": "invalid request", "problems": [{where, problem}]}`;
 *  - the gateway's refusals (401, 403, 404, 413, 429): `{"detail": "..."}`.
 * A body that is a Blob (a failed export) is not read here; use uc15BlobErrorText for those.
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

/** UC-15's message from a failed download: the error body arrives as a Blob because the call asks for a file. */
export async function uc15BlobErrorText(err: unknown): Promise<string> {
    if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
        try {
            const body = JSON.parse(await err.error.text());
            const copy = new HttpErrorResponse({ error: body, status: err.status, statusText: err.statusText, url: err.url ?? undefined });
            return uc15ErrorText(copy);
        } catch {
            /* not JSON: fall back below */
        }
    }
    return uc15ErrorText(err);
}
