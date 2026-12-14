import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TabsModule } from 'primeng/tabs';
import { SelectModule } from 'primeng/select';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';
import { Subscription, of, timer } from 'rxjs';
import { catchError, switchMap, takeWhile } from 'rxjs/operators';
import { StatCardComponent } from '@/shared/components/stat-card/stat-card.component';
import { AuthService } from '@/core/services/auth.service';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { AlertRun, JobState, RegulatorEntry, SchedulerJob, StaleRegulator } from '../../models/regulatory.model';
import { CrawlerApiService } from '../../services/crawler-api.service';
import { acronymOf, alertSeverity, fmtDateTime, fmtDuration, fmtNumber, runStateLabel, runStateSeverity } from '../../utils/display';

/** One monitor job as the Jobs tab lists it: the API's in-memory state joined to its scheduler entry. */
interface JobRow {
    job: string;
    /** False for a job config/scheduler.yml names but POST /trigger/monitor/{job} does not know. */
    runnable: boolean;
    scheduler: SchedulerJob | null;
    state: JobState | null;
}

type LevelFilter = 'warning' | 'critical' | null;

/**
 * Regulator Monitoring: what the monitor runs found. Alerts raised by the checks (GET /alerts),
 * regulators whose newest record is older than their limit (GET /monitoring/staleness), every
 * monitor job with its schedule and in-memory state (GET /trigger/monitor joined to
 * GET /scheduler/jobs; Run now is POST /trigger/monitor/{job}, polled with
 * GET /trigger/monitor/{job}) and the legacy full-pipeline state (GET /status/full).
 * Regulator names come from GET /trigger/regulators.
 */
@Component({
    selector: 'app-monitoring',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, TableModule, TagModule, TabsModule, SelectModule, TooltipModule, StatCardComponent],
    templateUrl: './monitoring.component.html'
})
export class MonitoringComponent implements OnInit, OnDestroy {
    private api = inject(CrawlerApiService);
    private toast = inject(MessageService);

    // registry (display names for the alert rows)
    readonly registry = signal<Record<string, RegulatorEntry>>({});

    // alerts
    level: LevelFilter = null;
    readonly levelOptions: { label: string; value: LevelFilter }[] = [
        { label: 'All', value: null },
        { label: 'Warning', value: 'warning' },
        { label: 'Critical', value: 'critical' }
    ];
    readonly alerts = signal<AlertRun[]>([]);
    readonly alertCount = signal<number | null>(null);
    readonly loadingAlerts = signal(false);
    readonly alertsError = signal<string | null>(null);

    // staleness
    readonly stale = signal<StaleRegulator[]>([]);
    readonly staleCount = signal<number | null>(null);
    readonly checkedAt = signal<string | null>(null);
    readonly loadingStale = signal(false);
    readonly staleError = signal<string | null>(null);

    // jobs
    readonly monitorJobs = signal<string[]>([]);
    readonly jobStates = signal<Record<string, JobState>>({});
    readonly stateNote = signal<string>('');
    readonly schedulerJobs = signal<SchedulerJob[]>([]);
    readonly schedulerTimezone = signal<string>('');
    readonly loadingJobs = signal(false);
    readonly jobsError = signal<string | null>(null);
    /** GET /trigger/monitor and GET /scheduler/jobs are the administrator's (UC2.SCHEDULER:VIEW); without it the
     *  Jobs tab says so instead of asking and being refused. Alerts, staleness and pipeline status stay. */
    readonly canSeeJobs = inject(AuthService).hasPermission(PERMISSIONS.uc2SchedulerView);
    readonly canSync = inject(AuthService).hasPermission(PERMISSIONS.uc2SyncEdit);
    readonly starting = signal<Set<string>>(new Set());
    private polls = new Map<string, Subscription>();

    // pipeline status
    readonly pipeline = signal<{ regulator: string; status: string }[]>([]);
    readonly pipelineAt = signal<string | null>(null);
    readonly loadingPipeline = signal(false);
    readonly pipelineError = signal<string | null>(null);

    readonly rows = computed<JobRow[]>(() => {
        const known = this.monitorJobs();
        const states = this.jobStates();
        const byName = new Map(this.schedulerJobs().map((j) => [j.job, j]));
        const names = new Set<string>(known);
        for (const j of this.schedulerJobs()) if (j.job.startsWith('monitor_')) names.add(j.job);
        return [...names].sort().map((job) => ({
            job,
            runnable: known.includes(job),
            scheduler: byName.get(job) ?? null,
            state: states[job] ?? null
        }));
    });
    readonly runningCount = computed(() => Object.values(this.jobStates()).filter((s) => s.state === 'running').length);
    readonly anyLoading = computed(() => this.loadingAlerts() || this.loadingStale() || this.loadingJobs() || this.loadingPipeline());

    readonly fmtDateTime = fmtDateTime;
    readonly fmtDuration = fmtDuration;
    readonly fmtNumber = fmtNumber;
    readonly acronymOf = acronymOf;
    readonly runStateLabel = runStateLabel;
    readonly runStateSeverity = runStateSeverity;
    readonly alertSeverity = alertSeverity;

    ngOnInit(): void {
        this.refresh();
    }

    ngOnDestroy(): void {
        for (const p of this.polls.values()) p.unsubscribe();
        this.polls.clear();
    }

    /** Reloads every section. */
    refresh(): void {
        this.loadRegistry();
        this.loadAlerts();
        this.loadStaleness();
        this.loadJobs();
        this.loadPipeline();
    }

    private errorText(err: any): string {
        return err?.error?.detail ?? err?.message ?? 'The crawler API did not answer.';
    }

    // ── registry ────────────────────────────────────────────────────────

    private loadRegistry(): void {
        this.api.regulators().subscribe({
            next: (r) => this.registry.set(r.regulators),
            error: () => undefined
        });
    }

    /** GET /alerts lists regulators by display name; GET /runs by registry key. Both are resolved here. */
    regulatorNames(run: AlertRun): string {
        const registry = this.registry();
        const names = run.regulators.map((r) => acronymOf(registry[r]?.display ?? r));
        return names.length ? names.join(', ') : '—';
    }

    // ── alerts ──────────────────────────────────────────────────────────

    loadAlerts(): void {
        this.loadingAlerts.set(true);
        this.alertsError.set(null);
        this.api.alerts({ level: this.level ?? undefined, limit: 100 }).subscribe({
            next: (r) => {
                this.alerts.set(r.alerts);
                this.alertCount.set(r.count);
                this.loadingAlerts.set(false);
            },
            error: (err) => {
                this.alertsError.set(this.errorText(err));
                this.loadingAlerts.set(false);
            }
        });
    }

    // ── staleness ───────────────────────────────────────────────────────

    loadStaleness(): void {
        this.loadingStale.set(true);
        this.staleError.set(null);
        this.api.staleness().subscribe({
            next: (r) => {
                this.stale.set([...r.stale].sort((a, b) => (b.days_since ?? 0) - (a.days_since ?? 0)));
                this.staleCount.set(r.stale_count);
                this.checkedAt.set(r.checked_at);
                this.loadingStale.set(false);
            },
            error: (err) => {
                this.staleError.set(this.errorText(err));
                this.loadingStale.set(false);
            }
        });
    }

    fmtDays(days: number | null | undefined): string {
        return days == null ? '—' : days.toFixed(1);
    }

    /** "danger" once a regulator is more than twice its limit overdue, "warn" before that. */
    staleSeverity(s: StaleRegulator): 'danger' | 'warn' {
        return s.days_since != null && s.days_since > 2 * s.limit_days ? 'danger' : 'warn';
    }

    // ── jobs ────────────────────────────────────────────────────────────

    loadJobs(): void {
        if (!this.canSeeJobs) return;
        this.loadingJobs.set(true);
        this.jobsError.set(null);
        this.api.monitorJobs().subscribe({
            next: (r) => {
                this.monitorJobs.set(r.jobs);
                this.jobStates.set(r.state);
                this.stateNote.set(r.note);
                this.loadingJobs.set(false);
                for (const [job, s] of Object.entries(r.state)) if (s.state === 'running') this.pollJob(job);
            },
            error: (err) => {
                this.jobsError.set(this.errorText(err));
                this.loadingJobs.set(false);
            }
        });
        this.loadScheduler();
    }

    private loadScheduler(): void {
        this.api.schedulerJobs().subscribe({
            next: (r) => {
                this.schedulerJobs.set(r.jobs);
                this.schedulerTimezone.set(r.timezone);
            },
            error: (err) => this.jobsError.set(this.jobsError() ?? this.errorText(err))
        });
    }

    scheduleText(j: SchedulerJob | null): string {
        if (!j) return '—';
        if (!j.schedule) return j.trigger ?? '—';
        return Object.entries(j.schedule)
            .map(([k, v]) => `${k}=${v}`)
            .join(' ');
    }

    isRunning(row: JobRow): boolean {
        return row.state?.state === 'running' || this.starting().has(row.job);
    }

    /** POST /trigger/monitor/{job}: 202 as soon as the job has started; the row is then polled. */
    runNow(row: JobRow): void {
        if (!row.runnable || this.isRunning(row)) return;
        this.starting.update((s) => new Set(s).add(row.job));
        this.api.triggerMonitorJob(row.job).subscribe({
            next: (res) => {
                this.starting.update((s) => {
                    const next = new Set(s);
                    next.delete(row.job);
                    return next;
                });
                this.setState(row.job, { state: 'running', started_at: res.started_at, job: row.job });
                this.toast.add({
                    severity: res.state === 'started' ? 'success' : 'info',
                    summary: res.state === 'started' ? 'Job started' : 'Already running',
                    detail: `${row.job} · the row updates every 10 s until it finishes.`
                });
                this.pollJob(row.job);
            },
            error: (err) => {
                this.starting.update((s) => {
                    const next = new Set(s);
                    next.delete(row.job);
                    return next;
                });
                this.toast.add({ severity: 'error', summary: 'Job not started', detail: `${row.job}: ${this.errorText(err)}` });
            }
        });
    }

    private setState(job: string, state: JobState): void {
        this.jobStates.update((all) => ({ ...all, [job]: state }));
    }

    /** GET /trigger/monitor/{job} every 10 s until the state is finished or failed. */
    private pollJob(job: string): void {
        if (this.polls.has(job)) return;
        const sub = timer(10_000, 10_000)
            .pipe(
                switchMap(() => this.api.jobStatus(job).pipe(catchError(() => of(null)))),
                takeWhile((s) => !s || s.state === 'running', true)
            )
            .subscribe({
                next: (s) => {
                    if (!s) return;
                    this.setState(job, s);
                    if (s.state === 'finished') {
                        this.toast.add({ severity: 'success', summary: 'Job finished', detail: `${job} finished ${fmtDateTime(s.finished_at)}.` });
                        this.afterJob(job);
                    } else if (s.state === 'failed') {
                        this.toast.add({ severity: 'error', summary: 'Job failed', detail: `${job}: ${s.error ?? 'no error text from the API'}` });
                        this.afterJob(job);
                    }
                },
                complete: () => this.polls.delete(job)
            });
        this.polls.set(job, sub);
    }

    private afterJob(job: string): void {
        this.polls.get(job)?.unsubscribe();
        this.polls.delete(job);
        this.loadScheduler();
        this.loadAlerts();
        this.loadStaleness();
    }

    // ── pipeline status ─────────────────────────────────────────────────

    loadPipeline(): void {
        this.loadingPipeline.set(true);
        this.pipelineError.set(null);
        this.api.pipelineStatus().subscribe({
            next: (r) => {
                this.pipeline.set(Object.entries(r.pipeline_status).map(([regulator, status]) => ({ regulator, status })));
                this.pipelineAt.set(r.timestamp);
                this.loadingPipeline.set(false);
            },
            error: (err) => {
                this.pipelineError.set(this.errorText(err));
                this.loadingPipeline.set(false);
            }
        });
    }

    pipelineSeverity(status: string): 'success' | 'danger' | 'info' | 'secondary' {
        const s = status.toLowerCase();
        if (s.includes('fail') || s.includes('error')) return 'danger';
        if (s.includes('running') || s.includes('progress')) return 'info';
        if (s.includes('complete') || s.includes('success') || s.includes('finish')) return 'success';
        return 'secondary';
    }
}
