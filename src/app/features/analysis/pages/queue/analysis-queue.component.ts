import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SelectModule } from 'primeng/select';
import { InputTextModule } from 'primeng/inputtext';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { TooltipModule } from 'primeng/tooltip';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { ProgressBarModule } from 'primeng/progressbar';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { AnalysisListRow, AnalysisRow, JobState } from '../../models/analysis.model';
import { Uc15ApiService } from '../../services/uc15-api.service';
import { uc15ErrorText } from '../../utils/uc15-errors';
import { STATE_LABEL, fmtDateTime, fmtElapsed, isLive, progressPercent, progressText, stateLabel, stateSeverity } from '../../utils/analysis-display';

/** How often the list is read again while anything is queued or running. */
const POLL_MS = 5000;

/**
 * Analysis Queue: the person's analyses, one row per regulation with its latest analysis and the
 * earlier ones under it (GET /v1/analyses). Polls quietly while anything is queued or running and
 * says when an analysis ends (GET /v1/analyses/activity). Cancel while live; archive and restore
 * once ended. The needs-review count comes from each finished analysis's summary until the list
 * carries it (B2).
 */
@Component({
    selector: 'app-analysis-queue',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, TableModule, TagModule, SelectModule, InputTextModule, IconFieldModule, InputIconModule, TooltipModule, ToggleSwitchModule, ProgressBarModule, ConfirmDialogModule],
    providers: [ConfirmationService],
    templateUrl: './analysis-queue.component.html'
})
export class AnalysisQueueComponent implements OnInit {
    private api = inject(Uc15ApiService);
    private router = inject(Router);
    private toast = inject(MessageService);
    private confirm = inject(ConfirmationService);
    private destroyRef = inject(DestroyRef);

    readonly rows = signal<AnalysisListRow[]>([]);
    readonly loading = signal(true);
    readonly error = signal<string | null>(null);
    readonly busy = signal<string | null>(null);
    /** needs_review from each finished analysis's summary, by job ID (a finished result doesn't change). */
    readonly reviewCounts = signal<Record<string, number>>({});

    archived = false;
    search = '';
    stateFilter: JobState | null = null;
    private readonly filterTick = signal(0);
    expanded: Record<string, boolean> = {};

    /** Jobs already known to have ended, so only new endings are announced. */
    private ended: Set<string> | null = null;

    readonly stateOptions = [{ label: 'All states', value: null }, ...(Object.keys(STATE_LABEL) as JobState[]).map((value) => ({ label: STATE_LABEL[value], value }))];

    readonly stateLabel = stateLabel;
    readonly stateSeverity = stateSeverity;
    readonly progressText = progressText;
    readonly progressPercent = progressPercent;
    readonly fmtDateTime = fmtDateTime;
    readonly fmtElapsed = fmtElapsed;
    readonly isLive = isLive;

    /** Every job in the list, the earlier versions included. */
    private readonly allJobs = computed<AnalysisRow[]>(() => this.rows().flatMap((r) => [r, ...r.versions]));

    readonly anyLive = computed(() => this.allJobs().some((j) => isLive(j.state)));

    readonly counts = computed(() => {
        const latest = this.rows();
        const reviews = this.reviewCounts();
        return {
            live: this.allJobs().filter((j) => isLive(j.state)).length,
            done: latest.filter((j) => j.state === 'done').length,
            withErrors: latest.filter((j) => j.state === 'done' && j.status === 'completed_with_errors').length,
            ended: latest.filter((j) => !isLive(j.state) && j.state !== 'done').length,
            needsReview: latest.reduce((sum, j) => sum + (reviews[j.job_id] ?? 0), 0)
        };
    });

    readonly filtered = computed(() => {
        this.filterTick();
        const q = this.search.trim().toLowerCase();
        return this.rows().filter((r) => (!this.stateFilter || r.state === this.stateFilter) && (!q || [r.title, r.regulator, r.reference].some((v) => (v ?? '').toLowerCase().includes(q))));
    });

    ngOnInit(): void {
        this.load();
        interval(POLL_MS)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => {
                if (this.anyLive() && !this.busy()) this.load(true);
            });
    }

    /** Reads the list; `background` keeps the table in place and the error banner unchanged. */
    load(background = false): void {
        if (!background) {
            this.loading.set(true);
            this.error.set(null);
        }
        this.api.analyses(this.archived, { quiet: true }).subscribe({
            next: (res) => {
                this.rows.set(res.analyses);
                this.loading.set(false);
                this.error.set(null);
                this.loadReviewCounts(res.analyses);
                this.announceEnded();
            },
            error: (err) => {
                this.loading.set(false);
                if (!background) this.error.set(uc15ErrorText(err));
            }
        });
    }

    toggleArchived(): void {
        this.expanded = {};
        this.load();
    }

    filtersChanged(): void {
        this.filterTick.update((n) => n + 1);
    }

    open(job: AnalysisRow): void {
        this.router.navigate(['/analysis', job.job_id]);
    }

    canCancel(job: AnalysisRow): boolean {
        return isLive(job.state);
    }

    canArchive(job: AnalysisRow): boolean {
        return !this.archived && !isLive(job.state);
    }

    askCancel(job: AnalysisRow): void {
        this.confirm.confirm({
            header: 'Cancel analysis',
            message: job.state === 'queued' ? `"${this.titleOf(job)}" has not started and will be removed from the queue.` : `"${this.titleOf(job)}" stops before its next model call.`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Cancel analysis',
            rejectLabel: 'Keep running',
            acceptButtonProps: { severity: 'danger' },
            rejectButtonProps: { severity: 'secondary', outlined: true },
            accept: () => this.run(job, 'cancel')
        });
    }

    archive(job: AnalysisRow): void {
        this.run(job, 'archive');
    }

    restore(job: AnalysisRow): void {
        this.run(job, 'restore');
    }

    titleOf(job: AnalysisRow): string {
        return job.title || job.reference || 'Untitled analysis';
    }

    reviewCount(job: AnalysisRow): number | null {
        const n = this.reviewCounts()[job.job_id];
        return n == null ? null : n;
    }

    private run(job: AnalysisRow, action: 'cancel' | 'archive' | 'restore'): void {
        this.busy.set(job.job_id);
        const call = action === 'cancel' ? this.api.cancel(job.job_id, { quiet: true }) : action === 'archive' ? this.api.archive(job.job_id, { quiet: true }) : this.api.restore(job.job_id, { quiet: true });
        call.subscribe({
            next: () => {
                this.busy.set(null);
                const done = { cancel: job.state === 'queued' ? 'Analysis cancelled' : 'Cancel requested', archive: 'Analysis archived', restore: 'Analysis restored' }[action];
                this.toast.add({ severity: 'success', summary: done, detail: this.titleOf(job) });
                this.load(true);
            },
            error: (err) => {
                this.busy.set(null);
                this.toast.add({ severity: 'error', summary: 'The analysis service refused', detail: uc15ErrorText(err) });
            }
        });
    }

    /** One quiet job-view read per finished analysis not seen yet; its summary carries needs_review. */
    private loadReviewCounts(rows: AnalysisListRow[]): void {
        const known = this.reviewCounts();
        for (const r of rows) {
            if (r.state !== 'done' || r.result !== 'available' || r.job_id in known) continue;
            this.api.analysis(r.job_id, { quiet: true }).subscribe({
                next: (v) => {
                    if (v.summary) this.reviewCounts.update((m) => ({ ...m, [r.job_id]: v.summary!.needs_review }));
                },
                error: () => undefined
            });
        }
    }

    /** Toasts analyses that ended since the page opened (GET /v1/analyses/activity). */
    private announceEnded(): void {
        this.api.activity({ quiet: true }).subscribe({
            next: (res) => {
                const ids = new Set(res.ended.map((e) => e.job_id));
                if (this.ended) {
                    for (const e of res.ended) {
                        if (this.ended.has(e.job_id)) continue;
                        const ok = e.state === 'done';
                        this.toast.add({
                            severity: ok ? (e.status === 'completed_with_errors' ? 'warn' : 'success') : 'warn',
                            summary: ok ? 'Analysis finished' : `Analysis ${STATE_LABEL[e.state].toLowerCase()}`,
                            detail: e.title || e.job_id
                        });
                    }
                }
                this.ended = ids;
            },
            error: () => undefined
        });
    }
}
