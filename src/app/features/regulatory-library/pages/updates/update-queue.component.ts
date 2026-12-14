import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { EMPTY, Observable, forkJoin, of } from 'rxjs';
import { expand, map, reduce } from 'rxjs/operators';
import { AuthService } from '@/core/services/auth.service';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { InputTextModule } from 'primeng/inputtext';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { TooltipModule } from 'primeng/tooltip';
import { DialogModule } from 'primeng/dialog';
import { TextareaModule } from 'primeng/textarea';
import { MessageService } from 'primeng/api';
import { CurrentUserService } from '@/core/services/current-user.service';
import { ChangeType, Decision, Run, RunChange } from '../../models/regulatory.model';
import { pendingByType } from '../../utils/pending';
import { CrawlerApiService } from '../../services/crawler-api.service';
import { CHANGE_LABEL, DECISION_LABEL, acronymOf, alertSeverity, changeSeverity, decisionSeverity, fmtDate, fmtDateTime, fmtDuration, fmtNumber, runStateLabel, runStateSeverity } from '../../utils/display';

interface RegulatorGroup {
    regulator: string;
    folders: FolderGroup[];
    counts: { total: number; pending: number; amended: number; fresh: number; withdrawn: number };
    expanded: boolean;
}

interface FolderGroup {
    folder: string;
    changes: RunChange[];
    pending: number;
    expanded: boolean;
}

/**
 * Regulatory Update Queue: what each sync found (new, amended, withdrawn documents) and the
 * reviewer's decision on every item. A change reaches the library only when accepted; rejecting
 * an amendment restores the previous stored version. Stages are the API's own decisions:
 * pending (awaiting review), accepted, rejected.
 */
/** One page of a sync's changes (the API's maximum) and the most the queue loads for one view. */
const PAGE = 500;
const MAX_CHANGES = 5000;
/** The newest syncs with changes awaiting review that "All syncs" loads together, one call per sync. */
const MAX_SYNCS_TOGETHER = 10;

/** The "All syncs" entry of the sync selector: every sync that still has changes awaiting review. */
export const ALL_SYNCS: Run = { run_id: 0, job: 'all', regulators: [], state: 'finished', started_at: null, finished_at: null, seconds: null, error: null, alert_level: 'none', alerts: [] };

@Component({
    selector: 'app-update-queue',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, TableModule, TagModule, SelectModule, SelectButtonModule, InputTextModule, IconFieldModule, InputIconModule, TooltipModule, DialogModule, TextareaModule],
    templateUrl: './update-queue.component.html'
})
export class UpdateQueueComponent implements OnInit {
    private api = inject(CrawlerApiService);
    readonly canApprove = inject(AuthService).hasPermission(PERMISSIONS.uc2ChangeApprove);
    private router = inject(Router);
    private toast = inject(MessageService);
    private user = inject(CurrentUserService);

    readonly runs = signal<Run[]>([]);
    readonly loadingRuns = signal(true);
    readonly error = signal<string | null>(null);
    readonly selectedRun = signal<Run | null>(null);
    readonly changes = signal<RunChange[]>([]);
    readonly loadingChanges = signal(false);
    readonly pendingTotals = signal<Record<ChangeType, number>>({ new: 0, modified: 0, deleted: 0 });

    view: 'tree' | 'grid' = 'tree';
    readonly viewOptions = [
        { label: 'Tree', value: 'tree', icon: 'pi pi-sitemap' },
        { label: 'Grid', value: 'grid', icon: 'pi pi-table' }
    ];
    readonly typeOptions = [
        { label: 'All change types', value: null },
        { label: 'New', value: 'new' },
        { label: 'Amendment', value: 'modified' },
        { label: 'Withdrawn', value: 'deleted' }
    ];
    readonly stageOptions = [
        { label: 'All stages', value: null },
        { label: 'Awaiting review', value: 'pending' },
        { label: 'Accepted', value: 'accepted' },
        { label: 'Rejected', value: 'rejected' }
    ];
    typeFilter: ChangeType | null = null;
    stageFilter: Decision | null = null;
    regulatorFilter: string | null = null;
    search = '';
    private readonly filterTick = signal(0);

    selectedRows: RunChange[] = [];
    readonly bulkDialog = signal<'accepted' | 'rejected' | null>(null);
    bulkNote = '';
    readonly deciding = signal(false);

    readonly latestRun = computed(() => this.runs()[0] ?? null);

    /** The selector's entries: "All syncs" first, then every sync newest first. */
    readonly runOptions = computed(() => [ALL_SYNCS, ...this.runs()]);
    readonly isAllSyncs = computed(() => this.selectedRun()?.run_id === 0);
    /** The syncs "All syncs" shows: those with changes awaiting review, newest first, at most MAX_SYNCS_TOGETHER. */
    readonly pendingRuns = computed(() => this.runs().filter((r) => this.changePending(r) > 0).slice(0, MAX_SYNCS_TOGETHER));

    readonly regulatorOptions = computed(() => {
        const names = new Set<string>();
        for (const c of this.changes()) if (c.regulator) names.add(c.regulator);
        return [{ label: 'All regulators', value: null }, ...[...names].sort().map((n) => ({ label: n, value: n }))];
    });

    readonly filtered = computed(() => {
        this.filterTick();
        const q = this.search.trim().toLowerCase();
        return this.changes().filter(
            (c) =>
                (!this.typeFilter || c.type === this.typeFilter) &&
                (!this.stageFilter || c.decision === this.stageFilter) &&
                (!this.regulatorFilter || c.regulator === this.regulatorFilter) &&
                (!q || [c.title, c.source_system, c.regulator, c.document_url].some((v) => (v ?? '').toLowerCase().includes(q)))
        );
    });

    readonly groups = computed<RegulatorGroup[]>(() => {
        const byRegulator = new Map<string, Map<string, RunChange[]>>();
        for (const c of this.filtered()) {
            const reg = c.regulator || 'Unknown regulator';
            const folder = c.source_system || 'Uncategorised';
            if (!byRegulator.has(reg)) byRegulator.set(reg, new Map());
            const folders = byRegulator.get(reg)!;
            if (!folders.has(folder)) folders.set(folder, []);
            folders.get(folder)!.push(c);
        }
        return [...byRegulator.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([regulator, folders]) => {
                const all = [...folders.values()].flat();
                return {
                    regulator,
                    expanded: true,
                    counts: {
                        total: all.length,
                        pending: all.filter((c) => c.decision === 'pending').length,
                        amended: all.filter((c) => c.type === 'modified').length,
                        fresh: all.filter((c) => c.type === 'new').length,
                        withdrawn: all.filter((c) => c.type === 'deleted').length
                    },
                    folders: [...folders.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([folder, changes]) => ({ folder, changes, pending: changes.filter((c) => c.decision === 'pending').length, expanded: true }))
                };
            });
    });

    readonly runCounts = computed(() => {
        const cs = this.changes();
        return {
            pending: cs.filter((c) => c.decision === 'pending').length,
            accepted: cs.filter((c) => c.decision === 'accepted').length,
            rejected: cs.filter((c) => c.decision === 'rejected').length,
            amendments: cs.filter((c) => c.type === 'modified' && c.decision === 'pending').length
        };
    });

    readonly awaitingTotal = computed(() => {
        const p = this.pendingTotals();
        return p.new + p.modified + p.deleted;
    });

    readonly CHANGE_LABEL = CHANGE_LABEL;
    readonly DECISION_LABEL = DECISION_LABEL;
    readonly changeSeverity = changeSeverity;
    readonly decisionSeverity = decisionSeverity;
    readonly runStateSeverity = runStateSeverity;
    readonly runStateLabel = runStateLabel;
    readonly alertSeverity = alertSeverity;
    readonly fmtDate = fmtDate;
    readonly fmtDateTime = fmtDateTime;
    readonly fmtDuration = fmtDuration;
    readonly fmtNumber = fmtNumber;
    readonly acronymOf = acronymOf;

    ngOnInit(): void {
        this.refresh();
    }

    refresh(): void {
        this.loadingRuns.set(true);
        this.error.set(null);
        this.api.runs({ limit: 100 }).subscribe({
            next: (r) => {
                this.runs.set(r.runs);
                this.pendingTotals.set(pendingByType(r.runs));
                this.loadingRuns.set(false);
                const current = this.selectedRun();
                const keep = current ? (current.run_id === 0 ? ALL_SYNCS : r.runs.find((x) => x.run_id === current.run_id)) : null;
                // first visit: everything awaiting review across syncs; nothing pending: the newest sync that found something
                const anyPending = r.runs.some((x) => this.changePending(x) > 0);
                const firstWithChanges = r.runs.find((x) => this.changeTotal(x) > 0) ?? r.runs[0] ?? null;
                this.selectRun(keep ?? (anyPending ? ALL_SYNCS : firstWithChanges));
            },
            error: (err) => {
                this.error.set(err?.error?.detail ?? err?.message ?? 'The crawler API did not answer.');
                this.loadingRuns.set(false);
            }
        });
    }

    selectRun(run: Run | null): void {
        this.selectedRun.set(run);
        this.selectedRows = [];
        this.changes.set([]);
        if (!run) return;
        this.loadingChanges.set(true);
        const runs = run.run_id === 0 ? this.pendingRuns() : [run];
        const loads = runs.map((r) => this.loadAllChanges(r));
        (loads.length ? forkJoin(loads) : of([] as RunChange[][])).subscribe({
            next: (parts) => {
                this.changes.set(parts.flat());
                this.loadingChanges.set(false);
            },
            error: () => this.loadingChanges.set(false)
        });
    }

    /** Every change of one sync, page after page, so the filters see the whole sync and not its first 500 rows. */
    private loadAllChanges(run: Run): Observable<RunChange[]> {
        const page = (offset: number) => this.api.runChanges(run.run_id, { limit: PAGE, offset });
        return page(0).pipe(
            expand((r) => (r.changes.length === PAGE && r.offset + PAGE < Math.min(r.total, MAX_CHANGES) ? page(r.offset + PAGE) : EMPTY)),
            map((r) => r.changes.map((c) => ({ ...c, run_id: run.run_id, run_finished_at: run.finished_at ?? run.started_at }))),
            reduce((all, part) => all.concat(part), [] as RunChange[])
        );
    }

    runLabel(run: Run): string {
        if (run.run_id === 0) {
            const n = this.pendingRuns().length;
            return n ? `All syncs with changes awaiting review · ${n} sync${n === 1 ? '' : 's'}` : 'All syncs with changes awaiting review · none';
        }
        const regs = run.regulators.length ? run.regulators.join(', ') : run.job;
        return `${fmtDateTime(run.finished_at ?? run.started_at)} · ${regs} · ${this.changeTotal(run)} change${this.changeTotal(run) === 1 ? '' : 's'}`;
    }

    changeTotal(run: Run): number {
        const c = run.changes;
        if (!c) return 0;
        return (c.new?.total ?? 0) + (c.modified?.total ?? 0) + (c.deleted?.total ?? 0);
    }

    changePending(run: Run): number {
        if (run.run_id === 0) return this.runs().reduce((n, r) => n + this.changePending(r), 0);
        const c = run.changes;
        if (!c) return 0;
        return (c.new?.pending ?? 0) + (c.modified?.pending ?? 0) + (c.deleted?.pending ?? 0);
    }

    filtersChanged(): void {
        this.filterTick.update((n) => n + 1);
    }

    review(change: RunChange): void {
        const runId = change.run_id ?? this.selectedRun()?.run_id;
        if (!runId) return;
        this.router.navigate(['/regulatory/updates', runId, 'changes', change.change_id]);
    }

    openBulk(decision: 'accepted' | 'rejected'): void {
        this.bulkNote = '';
        this.bulkDialog.set(decision);
    }

    pendingSelected(): RunChange[] {
        return this.selectedRows.filter((c) => c.decision === 'pending');
    }

    confirmBulk(): void {
        const decision = this.bulkDialog();
        const selected = this.pendingSelected();
        if (!decision || !selected.length) return;
        // the decision route is per sync: the ticked rows are grouped by the sync they came from
        const bySync = new Map<number, number[]>();
        for (const c of selected) {
            const runId = c.run_id ?? this.selectedRun()?.run_id ?? 0;
            if (runId) bySync.set(runId, [...(bySync.get(runId) ?? []), c.change_id]);
        }
        if (!bySync.size) return;
        this.deciding.set(true);
        const body = { decision, reviewed_by: this.reviewerName(), note: this.bulkNote || null };
        forkJoin([...bySync].map(([runId, ids]) => this.api.decideMany(runId, ids, body))).subscribe({
            next: (results) => {
                const decided = results.reduce((n, r) => n + r.decided, 0);
                const failed = results.flatMap((r) => r.failed);
                this.deciding.set(false);
                this.bulkDialog.set(null);
                this.toast.add({
                    severity: failed.length ? 'warn' : 'success',
                    summary: `${decided} change${decided === 1 ? '' : 's'} ${decision}`,
                    detail: failed.length ? `${failed.length} could not be decided: ${failed[0].error}` : undefined
                });
                this.refresh();
            },
            error: () => this.deciding.set(false)
        });
    }

    changeLabel(type: ChangeType): string {
        return CHANGE_LABEL[type];
    }

    decisionLabel(decision: Decision): string {
        return DECISION_LABEL[decision];
    }

    reviewerName(): string {
        return this.user.profile()?.name || this.user.profile()?.userId || 'reviewer';
    }
}
