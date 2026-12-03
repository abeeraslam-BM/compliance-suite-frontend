import { AlertLevel, ChangeType, Decision, JobRunState, RegulatorStatus } from '../models/regulatory.model';

export type TagSeverity = 'success' | 'secondary' | 'info' | 'warn' | 'danger' | 'contrast';

/** "24 Nov 2026, 16:00" or an em-dash placeholder when there is nothing to show. */
export function fmtDateTime(value: string | null | undefined): string {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** "24 Nov 2026". */
export function fmtDate(value: string | null | undefined): string {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** "4m 30s", "40s". */
export function fmtDuration(seconds: number | null | undefined): string {
    if (seconds == null) return '—';
    const s = Math.round(seconds);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rest = s % 60;
    if (m < 60) return rest ? `${m}m ${rest}s` : `${m}m`;
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m`;
}

export function fmtNumber(n: number | null | undefined): string {
    if (n == null) return '—';
    return n.toLocaleString('en-GB');
}

/** "Central Bank of Egypt (CBE)" -> "CBE"; a name without a bracketed acronym comes back whole. */
export function acronymOf(display: string | null | undefined): string {
    if (!display) return '';
    const m = display.match(/\(([^()]+)\)\s*$/);
    return m ? m[1] : display;
}

export const CHANGE_LABEL: Record<ChangeType, string> = { new: 'New', modified: 'Amendment', deleted: 'Withdrawn' };

export function changeSeverity(type: ChangeType): TagSeverity {
    return type === 'new' ? 'success' : type === 'modified' ? 'warn' : 'danger';
}

export const DECISION_LABEL: Record<Decision, string> = { pending: 'Awaiting review', accepted: 'Accepted', rejected: 'Rejected' };

export function decisionSeverity(decision: Decision): TagSeverity {
    return decision === 'pending' ? 'warn' : decision === 'accepted' ? 'success' : 'secondary';
}

export function runStateSeverity(state: string): TagSeverity {
    return state === 'finished' ? 'success' : state === 'failed' ? 'danger' : state === 'running' ? 'info' : 'secondary';
}

export function runStateLabel(state: JobRunState | string): string {
    switch (state) {
        case 'finished':
            return 'Completed';
        case 'failed':
            return 'Failed';
        case 'running':
            return 'Running';
        case 'never_started':
            return 'Not run';
        default:
            return state;
    }
}

export function alertSeverity(level: AlertLevel | string | null | undefined): TagSeverity {
    return level === 'critical' ? 'danger' : level === 'warning' ? 'warn' : level === 'info' ? 'info' : 'secondary';
}

export function regulatorStatusSeverity(status: RegulatorStatus | string): TagSeverity {
    return status === 'active' ? 'success' : status === 'blocked' ? 'danger' : 'secondary';
}

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Pulls a single string field out of a loosely typed detail object. */
export function detailText(detail: Record<string, unknown> | null | undefined, key: string): string | null {
    const v = detail?.[key];
    return typeof v === 'string' && v.trim() ? v : null;
}

/** "2026-01-11" from a Date, the form the API takes for published_date; null when there is no date. */
export function toIsoDate(d: Date | null | undefined): string | null {
    if (!d || isNaN(d.getTime())) return null;
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
}

/** The API's `detail` (a string, or FastAPI's list of validation errors), else a fallback. */
export function apiErrorText(err: unknown, fallback = 'The crawler API did not answer.'): string {
    const e = err as { error?: { detail?: unknown; message?: string }; message?: string } | null;
    const detail = e?.error?.detail;
    if (typeof detail === 'string' && detail) return detail;
    if (Array.isArray(detail)) {
        const parts = detail.map((d) => (d && typeof d === 'object' && 'msg' in d ? String((d as { msg: unknown }).msg) : String(d)));
        if (parts.length) return parts.join('; ');
    }
    return e?.error?.message || e?.message || fallback;
}
