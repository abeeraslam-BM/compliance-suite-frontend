import { Component, OnInit, computed, inject, signal } from '@angular/core';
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
                const keep = current ? r.runs.find((x) => x.run_id === current.run_id) : null;
                const firstWithChanges = r.runs.find((x) => this.changeTotal(x) > 0) ?? r.runs[0] ?? null;
                this.selectRun(keep ?? firstWithChanges);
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
        this.api.runChanges(run.run_id, { limit: 500 }).subscribe({
            next: (r) => {
                this.changes.set(r.changes);
                this.loadingChanges.set(false);
            },
            error: () => this.loadingChanges.set(false)
        });
    }

    runLabel(run: Run): string {
        const regs = run.regulators.length ? run.regulators.join(', ') : run.job;
        return `${fmtDateTime(run.finished_at ?? run.started_at)} · ${regs} · ${this.changeTotal(run)} change${this.changeTotal(run) === 1 ? '' : 's'}`;
    }

    changeTotal(run: Run): number {
        const c = run.changes;
        if (!c) return 0;
        return (c.new?.total ?? 0) + (c.modified?.total ?? 0) + (c.deleted?.total ?? 0);
    }

    changePending(run: Run): number {
        const c = run.changes;
        if (!c) return 0;
        return (c.new?.pending ?? 0) + (c.modified?.pending ?? 0) + (c.deleted?.pending ?? 0);
    }

    filtersChanged(): void {
        this.filterTick.update((n) => n + 1);
    }

    review(change: RunChange): void {
        const run = this.selectedRun();
        if (!run) return;
        this.router.navigate(['/regulatory/updates', run.run_id, 'changes', change.change_id]);
    }

    openBulk(decision: 'accepted' | 'rejected'): void {
        this.bulkNote = '';
        this.bulkDialog.set(decision);
    }

    pendingSelected(): RunChange[] {
        return this.selectedRows.filter((c) => c.decision === 'pending');
    }

    confirmBulk(): void {
        const run = this.selectedRun();
        const decision = this.bulkDialog();
        const ids = this.pendingSelected().map((c) => c.change_id);
        if (!run || !decision || !ids.length) return;
        this.deciding.set(true);
        this.api.decideMany(run.run_id, ids, { decision, reviewed_by: this.reviewerName(), note: this.bulkNote || null }).subscribe({
            next: (res) => {
                this.deciding.set(false);
                this.bulkDialog.set(null);
                this.toast.add({
                    severity: res.failed.length ? 'warn' : 'success',
                    summary: `${res.decided} change${res.decided === 1 ? '' : 's'} ${decision}`,
                    detail: res.failed.length ? `${res.failed.length} could not be decided: ${res.failed[0].error}` : undefined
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
