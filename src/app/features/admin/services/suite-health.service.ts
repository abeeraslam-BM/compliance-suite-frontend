import { HttpBackend, HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, timeout } from 'rxjs';

export type ServiceStatus = 'healthy' | 'degraded' | 'unreachable';

/** One probe of one service, as the Service Health cards show it. */
export interface ServiceHealth {
    ok: boolean;
    status: ServiceStatus;
    /** What the service said about itself, or why it could not be asked. */
    detail: string;
    /** null when no HTTP answer came back at all (network error, timeout). */
    httpStatus: number | null;
    /** Round trip measured in the browser. */
    ms: number;
    checkedAt: string;
    raw?: unknown;
}

type Outcome = { status: ServiceStatus; detail: string };
/** Reads a body the service answered with: a 2xx, or an error status that still carries its own JSON. */
type Interpret = (body: Record<string, unknown> | null) => Outcome;

const PROBE_TIMEOUT_MS = 10_000;

function asRecord(value: unknown): Record<string, unknown> | null {
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function text(body: Record<string, unknown> | null, key: string): string | null {
    const v = body?.[key];
    return typeof v === 'string' && v.trim() ? v : typeof v === 'number' ? String(v) : null;
}

/**
 * Health probes of the three services behind the suite gateway, one GET each, measured client-side:
 *  - identity service:   GET /auth/health         -> { status: "ok", service: "identity", version }
 *  - crawler API (UC-2): GET /crawlerapi/metrics  -> { generated_at, api, jobs, pending_review, database }
 *                        (the crawler's own /health is not a gateway route; /metrics is, with SUITE.HEALTH:VIEW)
 *  - policy API (UC-108): GET /policyapi/health   -> 200 { status: "ok" } or 503 { status: "down", database: "unreachable" }
 *                        (not a gateway route yet, so the gateway answers 404; the card says so, docs/11 section 6)
 *
 * The probes go through a plain HttpClient built on HttpBackend, so they skip the app's
 * interceptors: a service that is down must show as a grey tag on the card, not as an error
 * toast on every refresh. The browser still sends the sign-in cookie, which is all the gateway
 * needs. Every method completes with a ServiceHealth; none of them errors.
 */
@Injectable({ providedIn: 'root' })
export class SuiteHealthService {
    readonly identityPath = '/auth/health';
    readonly crawlerPath = '/crawlerapi/metrics';
    readonly policyPath = '/policyapi/health';

    private http = new HttpClient(inject(HttpBackend));

    /** GET /auth/health */
    identityHealth(): Observable<ServiceHealth> {
        return this.probe(this.identityPath, (body) => {
            if (!body) return { status: 'degraded', detail: 'Answered, but not with the expected JSON.' };
            const status = text(body, 'status') ?? 'unknown';
            const service = text(body, 'service') ?? 'identity';
            const version = text(body, 'version');
            const who = version ? `${service} v${version}` : service;
            return status === 'ok' ? { status: 'healthy', detail: `${who} · status ok` } : { status: 'degraded', detail: `${who} · status ${status}` };
        });
    }

    /** GET /crawlerapi/metrics: the crawler answered from its database (the route the gateway offers an administrator) */
    crawlerHealth(): Observable<ServiceHealth> {
        return this.probe(this.crawlerPath, (body) => {
            if (!body) return { status: 'degraded', detail: 'Answered, but not with the expected JSON.' };
            const generated = text(body, 'generated_at');
            if (!generated) return { status: 'degraded', detail: 'Answered, but without its metrics.' };
            const db = asRecord(body['database']);
            const tables = db ? Object.keys(db).length : 0;
            return { status: 'healthy', detail: `metrics answered${tables ? ` · ${tables} database tables counted` : ''}` };
        });
    }

    /** GET /policyapi/health (the policy API's own GET /health); 404 means the gateway has no route for it yet */
    policyHealth(): Observable<ServiceHealth> {
        return this.probe(this.policyPath, (body) => {
            if (!body) return { status: 'degraded', detail: 'Answered, but not with the expected JSON.' };
            const status = text(body, 'status') ?? 'unknown';
            const database = text(body, 'database');
            const detail = `status ${status}${database ? ', database ' + database : ''}`;
            return { status: status === 'ok' ? 'healthy' : 'degraded', detail };
        }).pipe(map((h) => (h.httpStatus === 404 ? { ...h, status: 'degraded' as const, detail: 'The gateway lists no health route for the policy API; raised with the gateway owner.' } : h)));
    }

    private probe(path: string, interpret: Interpret): Observable<ServiceHealth> {
        const started = performance.now();
        const done = (httpStatus: number | null, raw: unknown, outcome: Outcome): ServiceHealth => ({
            ok: outcome.status === 'healthy',
            status: outcome.status,
            detail: outcome.detail,
            httpStatus,
            ms: Math.round(performance.now() - started),
            checkedAt: new Date().toISOString(),
            raw
        });
        return this.http.get<unknown>(path, { observe: 'response' }).pipe(
            timeout(PROBE_TIMEOUT_MS),
            map((res) => done(res.status, res.body, interpret(asRecord(res.body)))),
            catchError((err: unknown) => {
                if (err instanceof HttpErrorResponse && err.status > 0) {
                    const body = asRecord(err.error);
                    // a service that answers 503 with its own status JSON is degraded, not unreachable
                    if (body && typeof body['status'] === 'string') return of(done(err.status, err.error, interpret(body)));
                    return of(done(err.status, err.error, { status: 'unreachable', detail: `HTTP ${err.status}${err.statusText ? ' ' + err.statusText : ''}` }));
                }
                const timedOut = (err as { name?: string })?.name === 'TimeoutError';
                return of(done(null, undefined, { status: 'unreachable', detail: timedOut ? `no answer within ${PROBE_TIMEOUT_MS / 1000} s` : 'no answer' }));
            })
        );
    }
}
