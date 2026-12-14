import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { AuthService } from '@/core/services/auth.service';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SelectModule } from 'primeng/select';
import { CheckboxModule } from 'primeng/checkbox';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';
import { Subscription, forkJoin, of, timer } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { Category, JobState, RegulatorEntry, Run, ScheduleMode, ScheduleSetRequest, SchedulerJob, SyncSchedule, SyncScopeRecord } from '../../models/regulatory.model';
import { CrawlerApiService } from '../../services/crawler-api.service';
import { LibraryTreeService } from '../../services/library-tree.service';
import { SyncScopeService } from '../../services/sync-scope.service';
import { apiErrorText, WEEKDAYS, acronymOf, alertSeverity, fmtDateTime, fmtDuration, fmtNumber, regulatorStatusSeverity, runStateLabel, runStateSeverity } from '../../utils/display';

/** One regulator as the Scope section lists it: catalogue entry joined to the API's registry. */
interface RegulatorRow {
    display: string;
    key: string | null;
    status: 'active' | 'blocked' | 'unwired' | 'unlisted';
    job: string | null;
    regulations: number | null;
    lastRun: Run | null;
    jobState: JobState | null;
}

/**
 * Sync Configuration: connection to the crawler API, the catalogue of countries and regulators,
 * the client's scope (one country, ticked regulators), the schedule, Sync now and the sync history.
 * Scope and schedule are kept in browser storage (SyncScopeService) because the API has no
 * endpoint for them; the schedule the API actually runs is config/scheduler.yml, shown read-only.
 */
/** The crawler's weekday names, in the order of WEEKDAYS (index 0 = Monday). */
const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

@Component({
    selector: 'app-sync-config',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, TableModule, TagModule, SelectModule, CheckboxModule, TooltipModule],
    templateUrl: './sync-config.component.html'
})
export class SyncConfigComponent implements OnInit, OnDestroy {
    private api = inject(CrawlerApiService);
    /** Sync now, Run now and the saved scope and schedule are UC2.SYNC:EDIT; the crawler's own schedule table is UC2.SCHEDULER:VIEW. */
    readonly canSync = inject(AuthService).hasPermission(PERMISSIONS.uc2SyncEdit);
    readonly canSeeJobs = inject(AuthService).hasPermission(PERMISSIONS.uc2SchedulerView);
    private scopeStore = inject(SyncScopeService);
    private tree = inject(LibraryTreeService);
    private toast = inject(MessageService);

    // 1. connection
    readonly endpoint = this.api.baseUrl;
    readonly testing = signal(false);
    readonly connection = signal<{ ok: boolean; message: string; at: string } | null>(this.scopeStore.scope().lastTest);

    // 2. catalogue
    readonly countries = signal<Category[]>([]);
    readonly regulatorsByCountry = signal<Map<number, Category[]>>(new Map());
    readonly registry = signal<Record<string, RegulatorEntry>>({});
    readonly catalogueLoadedAt = signal<string | null>(null);
    readonly loadingCatalogue = signal(false);
    readonly catalogueError = signal<string | null>(null);

    // 3. scope
    country: string | null = null;
    readonly ticked = signal<Set<string>>(new Set());
    readonly rows = signal<RegulatorRow[]>([]);
    readonly loadingRows = signal(false);

    // 4. schedule
    schedule: SyncSchedule = { mode: 'manual', time: '02:00', weekday: 0 };
    readonly modeOptions: { label: string; value: ScheduleMode }[] = [
        { label: 'Manual only', value: 'manual' },
        { label: 'Daily', value: 'daily' },
        { label: 'Weekly', value: 'weekly' }
    ];
    readonly weekdayOptions = WEEKDAYS.map((label, value) => ({ label, value }));
    readonly schedulerJobs = signal<SchedulerJob[]>([]);
    readonly schedulerTimezone = signal<string>('');

    // sync and history
    readonly syncing = signal(false);
    readonly runningJobs = signal<Record<string, JobState>>({});
    readonly history = signal<Run[]>([]);
    readonly loadingHistory = signal(false);
    readonly savedAt = signal<string | null>(this.scopeStore.scope().savedAt);
    /** CHG-038: the scope as the crawler API holds it; null until GET /sync/scope has answered. */
    readonly scopeRecord = signal<SyncScopeRecord | null>(null);
    /** CHG-038: true when the API's scope route is not reachable (no gateway rule yet): the browser copy is in use. */
    readonly scopeOffline = signal(false);
    readonly dirty = signal(false);
    private poll: Subscription | null = null;

    readonly countryOptions = computed(() => this.countries().map((c) => ({ label: c.title, value: c.title })));
    readonly tickedCount = computed(() => this.ticked().size);
    readonly tickedRegulations = computed(() =>
        this.rows()
            .filter((r) => this.ticked().has(r.display))
            .reduce((n, r) => n + (r.regulations ?? 0), 0)
    );
    readonly anyRunning = computed(() => Object.values(this.runningJobs()).some((j) => j.state === 'running'));

    readonly fmtDateTime = fmtDateTime;
    readonly fmtDuration = fmtDuration;
    readonly fmtNumber = fmtNumber;
    readonly acronymOf = acronymOf;
    readonly runStateLabel = runStateLabel;
    readonly runStateSeverity = runStateSeverity;
    readonly regulatorStatusSeverity = regulatorStatusSeverity;
    readonly alertSeverity = alertSeverity;

    ngOnInit(): void {
        const saved = this.scopeStore.scope();
        this.country = saved.country;
        this.ticked.set(new Set(saved.regulators));
        this.schedule = { ...saved.schedule };
        this.loadScope();
        this.loadCatalogue();
        this.loadHistory();
        this.loadScheduler();
    }

    /** CHG-038: the installation's scope from the API replaces the browser copy; a 404 (no gateway rule yet) keeps the copy. */
    loadScope(): void {
        this.api.syncScope().subscribe({
            next: (r) => {
                this.scopeRecord.set(r);
                this.scopeOffline.set(false);
                if (r.set) {
                    this.country = r.country;
                    this.ticked.set(new Set(r.regulators));
                    this.dirty.set(false);
                    this.buildRows();
                }
            },
            error: () => this.scopeOffline.set(true)
        });
    }

    ngOnDestroy(): void {
        this.poll?.unsubscribe();
    }

    // ── 1. connection ───────────────────────────────────────────────────

    /**
     * The probe is one smallest library read, not the API's health route: the gateway keeps
     * `/health` on the internal network, and a regulation coming back proves the gateway, the API
     * and its database in one call with a code every library reader holds.
     */
    testConnection(): void {
        this.testing.set(true);
        this.api.regulations({ limit: 1 }).subscribe({
            next: (r) => {
                const ok = r.success !== false;
                const message = ok ? `API reachable, database connected (${fmtNumber(r.pagination.total)} regulations stored)` : 'API reachable, but the library did not answer';
                this.scopeStore.recordTest(ok, message);
                this.connection.set({ ok, message, at: new Date().toISOString() });
                this.testing.set(false);
            },
            error: (err) => {
                const message = `No answer from ${this.endpoint} (${err?.status || 'network'})`;
                this.scopeStore.recordTest(false, message);
                this.connection.set({ ok: false, message, at: new Date().toISOString() });
                this.testing.set(false);
            }
        });
    }

    // ── 2. catalogue ────────────────────────────────────────────────────

    loadCatalogue(): void {
        this.loadingCatalogue.set(true);
        this.catalogueError.set(null);
        forkJoin([this.api.rootCategories(), this.api.regulators()]).subscribe({
            next: ([roots, regs]) => {
                this.countries.set(roots.data);
                this.registry.set(regs.regulators);
                const requests = roots.data.map((c) => this.api.childCategories(c.compliancecategory_id).pipe(map((r) => [c.compliancecategory_id, r.data] as [number, Category[]])));
                (requests.length ? forkJoin(requests) : of([] as [number, Category[]][])).subscribe({
                    next: (pairs) => {
                        this.regulatorsByCountry.set(new Map(pairs));
                        this.catalogueLoadedAt.set(new Date().toISOString());
                        this.loadingCatalogue.set(false);
                        this.buildRows();
                    },
                    error: () => this.loadingCatalogue.set(false)
                });
            },
            error: (err) => {
                this.catalogueError.set(err?.error?.detail ?? err?.message ?? 'The crawler API did not answer.');
                this.loadingCatalogue.set(false);
            }
        });
    }

    totalRegulators(): number {
        let n = 0;
        for (const list of this.regulatorsByCountry().values()) n += list.length;
        return n;
    }

    // ── 3. scope ────────────────────────────────────────────────────────

    onCountryChange(): void {
        this.ticked.set(new Set());
        this.dirty.set(true);
        this.buildRows();
    }

    toggle(row: RegulatorRow, on: boolean): void {
        const next = new Set(this.ticked());
        if (on) next.add(row.display);
        else next.delete(row.display);
        this.ticked.set(next);
        this.dirty.set(true);
    }

    isTicked(row: RegulatorRow): boolean {
        return this.ticked().has(row.display);
    }

    tickAll(on: boolean): void {
        this.ticked.set(
            on
                ? new Set(
                      this.rows()
                          .filter((r) => r.status === 'active')
                          .map((r) => r.display)
                  )
                : new Set()
        );
        this.dirty.set(true);
    }

    private buildRows(): void {
        const country = this.countries().find((c) => c.title === this.country);
        if (!country) {
            this.rows.set([]);
            return;
        }
        const registry = this.registry();
        const byDisplay = new Map(Object.entries(registry).map(([key, e]) => [e.display, { key, ...e }]));
        const children = this.regulatorsByCountry().get(country.compliancecategory_id) ?? [];
        const rows: RegulatorRow[] = children.map((c) => {
            const entry = byDisplay.get(c.title);
            return {
                display: c.title,
                key: entry?.key ?? null,
                status: entry?.status ?? 'unlisted',
                job: entry?.job ?? null,
                regulations: null,
                lastRun: null,
                jobState: null
            };
        });
        this.rows.set(rows);
        this.loadingRows.set(true);
        // regulation counts come from GET /regulations?regulator=<name>&limit=1 (pagination.total)
        const counts = rows.map((r) =>
            this.api.regulations({ regulators: [r.display], limit: 1 }).pipe(
                map((res) => res.pagination.total),
                catchError(() => of(null))
            )
        );
        (counts.length ? forkJoin(counts) : of([] as (number | null)[])).subscribe((totals) => {
            this.rows.set(this.rows().map((r, i) => ({ ...r, regulations: totals[i] ?? null })));
            this.loadingRows.set(false);
            this.attachHistory();
        });
    }

    private attachHistory(): void {
        const runs = this.history();
        const jobs = this.runningJobs();
        this.rows.set(
            this.rows().map((r) => ({
                ...r,
                lastRun: runs.find((run) => (r.key && run.regulators.includes(r.key)) || (r.job && run.job === r.job)) ?? null,
                jobState: r.job ? (jobs[r.job] ?? null) : null
            }))
        );
    }

    // ── 4. schedule ─────────────────────────────────────────────────────

    scheduleChanged(): void {
        this.dirty.set(true);
    }

    loadScheduler(): void {
        if (!this.canSeeJobs) return;
        this.api.schedulerJobs().subscribe({
            next: (r) => {
                this.schedulerJobs.set(r.jobs);
                this.schedulerTimezone.set(r.timezone);
            },
            error: () => undefined
        });
    }

    jobsForScope(): SchedulerJob[] {
        const jobs = new Set(
            this.rows()
                .filter((r) => this.isTicked(r) && r.job)
                .map((r) => r.job as string)
        );
        return this.schedulerJobs().filter((j) => jobs.has(j.job));
    }

    scheduleText(j: SchedulerJob): string {
        if (!j.schedule) return j.trigger ?? '—';
        return Object.entries(j.schedule)
            .map(([k, v]) => `${k}=${v}`)
            .join(' ');
    }

    // ── save, sync, history ─────────────────────────────────────────────

    /** The schedule request for the chosen mode: Manual only = the crawler's job off; weekday index 0 = Monday. */
    scheduleRequest(): ScheduleSetRequest {
        const [hour, minute] = (this.schedule.time || '02:00').split(':').map((x) => Number(x));
        if (this.schedule.mode === 'daily') return { mode: 'daily', hour, minute };
        if (this.schedule.mode === 'weekly') return { mode: 'weekly', hour, minute, weekday: WEEKDAY_KEYS[this.schedule.weekday] ?? 'mon' };
        return { mode: 'off' };
    }

    /** The scheduler jobs behind the ticked regulators (one regulator may have none). */
    jobsToSchedule(): string[] {
        return [...new Set(this.rows().filter((r) => this.isTicked(r) && r.job).map((r) => r.job as string))];
    }

    readonly savingSchedule = signal(false);

    save(): void {
        const saved = this.scopeStore.save({ country: this.country, regulators: [...this.ticked()], schedule: { ...this.schedule }, lastTest: this.connection() });
        this.savedAt.set(saved.savedAt);
        this.dirty.set(false);
        // CHG-038: the scope goes to the crawler first, so the other regulators' jobs stop; then the schedules
        const regulators = [...this.ticked()];
        if (regulators.length) {
            this.api.setSyncScope({ country: this.country, regulators }).subscribe({
                next: (r) => {
                    this.scopeRecord.set(r);
                    this.scopeOffline.set(false);
                    this.loadScheduler();
                },
                error: (err) => {
                    this.scopeOffline.set(true);
                    this.toast.add({ severity: 'warn', summary: 'Scope kept in this browser only', detail: apiErrorText(err, 'The crawler API did not take the scope') });
                }
            });
        }
        // CHG-034: the schedule goes to the crawler, one call per ticked regulator's job
        const jobs = this.jobsToSchedule();
        if (!jobs.length) {
            this.toast.add({ severity: 'success', summary: 'Settings saved', detail: `${this.country ?? 'No country'} · no regulator ticked, so no crawler schedule changed` });
            return;
        }
        const body = this.scheduleRequest();
        this.savingSchedule.set(true);
        forkJoin(jobs.map((job) => this.api.setSchedule(job, body).pipe(catchError(() => of(null))))).subscribe((results) => {
            this.savingSchedule.set(false);
            const failed = jobs.filter((_, i) => !results[i]);
            this.loadScheduler();
            if (failed.length) {
                this.toast.add({ severity: 'warn', summary: 'Schedule partly saved', detail: `The crawler refused ${failed.length} of ${jobs.length} job(s): ${failed.join(', ')}` });
            } else {
                const what = body.mode === 'off' ? 'automatic runs off' : body.mode === 'daily' ? `daily at ${this.schedule.time}` : `weekly on ${WEEKDAYS[this.schedule.weekday]} at ${this.schedule.time}`;
                this.toast.add({ severity: 'success', summary: 'Settings saved', detail: `${jobs.length} crawler job(s) ${what}; the scheduler applies it within ten seconds` });
            }
        });
    }

    discard(): void {
        const saved = this.scopeStore.scope();
        this.country = saved.country;
        this.ticked.set(new Set(saved.regulators));
        this.schedule = { ...saved.schedule };
        this.dirty.set(false);
        this.buildRows();
    }

    syncNow(): void {
        const names = [...this.ticked()];
        if (!names.length) {
            this.toast.add({ severity: 'warn', summary: 'Nothing to sync', detail: 'Tick at least one regulator.' });
            return;
        }
        this.syncing.set(true);
        this.api.triggerRegulators(names).subscribe({
            next: (res) => {
                this.syncing.set(false);
                const started = Object.values(res.jobs).filter((j) => j.state === 'started').length;
                const already = Object.values(res.jobs).filter((j) => j.state === 'already_running').length;
                const refused = Object.entries(res.requested).filter(([, o]) => o.status !== 'triggered');
                this.toast.add({
                    severity: refused.length ? 'warn' : 'success',
                    summary: started ? `${started} job(s) started` : already ? 'Already running' : 'Nothing started',
                    detail: refused.length ? refused.map(([name, o]) => `${name}: ${o.status}`).join('; ') : 'The crawler is working; results appear in the review queue when it finishes.'
                });
                this.startPolling();
            },
            error: (err) => {
                this.syncing.set(false);
                this.toast.add({ severity: 'error', summary: 'Sync not started', detail: err?.error?.detail ?? err?.message ?? 'The crawler API did not answer.' });
            }
        });
    }

    private startPolling(): void {
        this.poll?.unsubscribe();
        this.poll = timer(0, 10_000)
            .pipe(switchMap(() => this.api.regulatorJobStatus().pipe(catchError(() => of(null)))))
            .subscribe((status) => {
                if (!status) return;
                const before = this.anyRunning();
                this.runningJobs.set(status.jobs);
                this.attachHistory();
                const now = this.anyRunning();
                if (before && !now) {
                    this.toast.add({ severity: 'info', summary: 'Sync finished', detail: 'Open the review queue to see what changed.' });
                    this.tree.clear();
                    this.loadHistory();
                    this.poll?.unsubscribe();
                    this.poll = null;
                }
            });
    }

    loadHistory(): void {
        this.loadingHistory.set(true);
        forkJoin([this.api.runs({ limit: 30 }), this.api.regulatorJobStatus().pipe(catchError(() => of(null)))]).subscribe({
            next: ([runs, status]) => {
                this.history.set(runs.runs);
                if (status) this.runningJobs.set(status.jobs);
                this.loadingHistory.set(false);
                this.attachHistory();
                if (this.anyRunning()) this.startPolling();
            },
            error: () => this.loadingHistory.set(false)
        });
    }

    runScope(run: Run): string {
        const registry = this.registry();
        const names = run.regulators.map((k) => acronymOf(registry[k]?.display ?? k));
        return names.length ? names.join(', ') : run.job;
    }

    scanned(run: Run): number | null {
        const c = run.changes;
        if (!c) return null;
        return c.new.total + c.modified.total + c.deleted.total;
    }
}
