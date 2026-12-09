import { Disposition, Job, JobState, Priority, ResultStatus } from '../models/analysis.model';

export type TagSeverity = 'success' | 'secondary' | 'info' | 'warn' | 'danger' | 'contrast';

/** What a person reads for each job state. `stopped` covers the cost cap and a refused model; the reason is in `error`. */
export const STATE_LABEL: Record<JobState, string> = {
    queued: 'Queued',
    running: 'Running',
    done: 'Done',
    failed: 'Failed',
    cancelled: 'Cancelled',
    stopped: 'Stopped',
    interrupted: 'Interrupted'
};

export const STATE_SEVERITY: Record<JobState, TagSeverity> = {
    queued: 'secondary',
    running: 'info',
    done: 'success',
    failed: 'danger',
    cancelled: 'secondary',
    stopped: 'warn',
    interrupted: 'warn'
};

/** queued and running are live: they can be cancelled and the list keeps polling while any is. */
export function isLive(state: JobState): boolean {
    return state === 'queued' || state === 'running';
}

/** The tag text: "Done, with errors" when some steps failed (see the analysis's flags). */
export function stateLabel(job: Pick<Job, 'state' | 'status'>): string {
    return job.state === 'done' && job.status === 'completed_with_errors' ? 'Done, with errors' : STATE_LABEL[job.state];
}

export function stateSeverity(job: Pick<Job, 'state' | 'status'>): TagSeverity {
    return job.state === 'done' && (job.status as ResultStatus | null) === 'completed_with_errors' ? 'warn' : STATE_SEVERITY[job.state];
}

/** "Step 3 of 9: quotes", with "12 of 40" when the step counts items. Empty before the job starts. */
export function progressText(job: Job): string {
    const p = job.progress;
    if (!p || p.step == null) return '';
    const items = p.total ? ` (${p.done} of ${p.total})` : '';
    return `Step ${p.step} of ${p.of}: ${p.name}${items}`;
}

/** Overall percent: whole steps done, plus the share of the current step. */
export function progressPercent(job: Job): number {
    const p = job.progress;
    if (!p || p.step == null || !p.of) return 0;
    const within = p.total ? Math.min(p.done / p.total, 1) : 0;
    return Math.round(((p.step - 1 + within) / p.of) * 100);
}

/** "24 Nov 2026, 16:00", or an em-dash when there is nothing to show. */
export function fmtDateTime(value: string | null | undefined): string {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** "24 Nov 2026" for a date without a time, or an em-dash. */
export function fmtDate(value: string | null | undefined): string {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** The AI notice UC-15 puts on every result and export (api/export.py NOTICE); the register has no disclosure of its own. */
export const AI_NOTICE = 'Produced by AI models. A person should review it before relying on it.';

/** The time between two instants (or until now): "4m", "2h 5m". */
export function fmtElapsed(from: string | null | undefined, to?: string | null): string {
    if (!from) return '—';
    const start = new Date(from).getTime();
    const end = to ? new Date(to).getTime() : Date.now();
    if (isNaN(start) || isNaN(end)) return '—';
    const m = Math.max(0, Math.round((end - start) / 60000));
    if (m < 60) return `${m}m`;
    return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** What each disposition means to a reader. */
export const DISPOSITION_LABEL: Record<Disposition, string> = {
    OBL: 'Obligation',
    COND: 'Conditional',
    REG: 'About the regulator',
    DEF: 'Definition',
    INFO: 'Information'
};

export const DISPOSITION_SEVERITY: Record<Disposition, TagSeverity> = {
    OBL: 'danger',
    COND: 'warn',
    REG: 'info',
    DEF: 'secondary',
    INFO: 'secondary'
};

export const PRIORITY_SEVERITY: Record<Priority, TagSeverity> = {
    High: 'danger',
    Medium: 'warn',
    Low: 'secondary'
};

/** "Obligation", or the code itself when UC-15 sends one this screen doesn't know. */
export function dispositionLabel(d: string | null | undefined): string {
    return (d && DISPOSITION_LABEL[d as Disposition]) || d || '—';
}

export function dispositionSeverity(d: string | null | undefined): TagSeverity {
    return (d && DISPOSITION_SEVERITY[d as Disposition]) || 'secondary';
}

export function prioritySeverity(p: string | null | undefined): TagSeverity {
    return (p && PRIORITY_SEVERITY[p as Priority]) || 'secondary';
}

/** "$0.42" ("$0.0031" below a cent), or an em-dash. */
export function fmtCost(value: number | null | undefined): string {
    if (value == null) return '—';
    return '$' + value.toFixed(value > 0 && value < 0.01 ? 4 : 2);
}
