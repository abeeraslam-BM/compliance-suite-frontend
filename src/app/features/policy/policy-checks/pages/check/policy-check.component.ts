import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, Subscription, debounceTime, finalize, interval } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { ProgressBarModule } from 'primeng/progressbar';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SelectModule } from 'primeng/select';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TabsModule } from 'primeng/tabs';
import { TagModule } from 'primeng/tag';
import { NotifyMeComponent } from '../../../components/notify-me.component';
import { StageBarComponent } from '../../../components/stage-bar.component';
import { ReviewProgressComponent } from '../../../components/review-progress.component';
import { InstructionFlagsComponent } from '../../../components/instruction-flags.component';
import { MissingDocumentsComponent } from '../../../components/missing-documents.component';
import { CheckNotificationService } from '../../../services/check-notifications.service';
import { PolicyCheckApiService } from '../../services/policy-check-api.service';
import { ChangeOutcome, MapClause, PolicyCheck, PolicyMap, VersionChange, VersionChanges } from '../../models/policy-check.model';
import { RegulationCheckApiService } from '../../../regulation-checks/services/regulation-check-api.service';
import { FindingRow, ItemsPage, RequirementRow, Tab } from '../../../regulation-checks/models/regulation-check.model';
import { isRunning, kindText, kindTone, priorityTone, statusText, statusTone } from '../../../regulation-checks/utils/regulation-check-display';

type PolicyTab = 'fix' | 'changes' | 'map' | 'by_regulation' | 'covered' | 'out_of_scope';
const PAGE = 50;
const STEPS = ['Received', 'Reading the policy', 'Collecting the obligations', 'Finding clauses', 'Judging coverage', 'Placing changes', 'Writing the fixes', 'Result'];

/** One policy check (D81): progress, counts, and Problems / Map / By regulation / Covered / Out of scope. */
@Component({
    selector: 'app-pc-policy-check',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        RouterLink,
        NotifyMeComponent,
        MissingDocumentsComponent,
        StageBarComponent,
        ReviewProgressComponent,
        InstructionFlagsComponent,
        ButtonModule,
        IconFieldModule,
        InputIconModule,
        InputTextModule,
        ProgressBarModule,
        SelectButtonModule,
        SelectModule,
        TableModule,
        TabsModule,
        TagModule
    ],
    templateUrl: './policy-check.component.html'
})
export class PolicyCheckComponent implements OnInit, OnDestroy {
    private api = inject(PolicyCheckApiService);
    private notices = inject(CheckNotificationService);
    private review = inject(RegulationCheckApiService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private poll?: Subscription;
    private searchChanged = new Subject<void>();

    readonly statusText = statusText;
    readonly statusTone = statusTone;
    readonly kindText = kindText;
    readonly kindTone = kindTone;
    readonly priorityTone = priorityTone;
    readonly isRunning = isRunning;
    readonly steps = STEPS;
    readonly pageSize = PAGE;
    readonly verdictTone: Partial<Record<string, 'success' | 'info' | 'warn' | 'danger' | 'secondary'>> = {
        covered: 'success',
        partial: 'info',
        gap: 'warn',
        conflict: 'danger',
        out_of_scope: 'secondary',
        failed: 'danger'
    };
    readonly roleText: Partial<Record<string, string>> = {
        covers: 'Fully addresses',
        partly_covers: 'Partially addresses',
        conflicts: 'Contradicts',
        stricter: 'Exceeds requirement'
    };
    readonly outcomes: { value: ChangeOutcome; label: string; tone: 'success' | 'info' | 'warn' | 'danger' | 'secondary' }[] = [
        { value: 'lost_cover', label: 'Coverage lost', tone: 'danger' },
        { value: 'new_conflict', label: 'New conflict', tone: 'danger' },
        { value: 'weaker', label: 'Coverage reduced', tone: 'warn' },
        { value: 'moved', label: 'Coverage maintained', tone: 'info' },
        { value: 'improved', label: 'Coverage improved', tone: 'success' },
        { value: 'not_judged', label: 'Not assessed', tone: 'secondary' }
    ];
    readonly mapFilters = [
        { label: 'All', value: 'all' },
        { label: 'Linked to a regulation', value: 'linked' },
        { label: 'Internal rule', value: 'internal_rule' }
    ];

    checkId = '';
    check: PolicyCheck | null = null;
    tab: PolicyTab = 'fix';
    page: ItemsPage<FindingRow | RequirementRow> | null = null;
    map: PolicyMap | null = null;
    changes: VersionChanges | null = null;
    outcomeFilter: ChangeOutcome | null = null;
    showStillOpen = false;
    mapFilter: 'all' | 'linked' | 'internal_rule' = 'all';
    opened = new Set<number>();
    loading = true;
    first = 0;
    search = '';
    priority: string | null = null;
    kind: string | null = null;

    ngOnInit(): void {
        this.checkId = this.route.snapshot.paramMap.get('id') ?? '';
        this.tab = (this.route.snapshot.queryParamMap.get('tab') as PolicyTab) || 'fix';
        this.loadCheck();
        this.loadItems();
        this.searchChanged.pipe(debounceTime(300)).subscribe(() => this.reset());
        this.poll = interval(4000).subscribe(() => {
            if (this.check && isRunning(this.check.status)) {
                this.loadCheck();
                this.loadItems(false);
            }
        });
    }

    ngOnDestroy(): void {
        this.poll?.unsubscribe();
    }

    private loadCheck(): void {
        this.api.check(this.checkId).subscribe((c) => {
            this.check = c;
            if (!isRunning(c.status)) this.notices.viewed(this.checkId); // seen: off the bell
        });
    }

    loadItems(spinner = true): void {
        if (this.tab === 'by_regulation') {
            this.loading = false;
            return;
        }
        if (spinner) this.loading = true;
        if (this.tab === 'changes') {
            this.api
                .changes(this.checkId)
                .pipe(finalize(() => (this.loading = false)))
                .subscribe((c) => (this.changes = c));
            return;
        }
        if (this.tab === 'map') {
            this.api
                .map(this.checkId)
                .pipe(finalize(() => (this.loading = false)))
                .subscribe((m) => (this.map = m));
            return;
        }
        this.review
            .items(this.checkId, this.tab as Tab, {
                priority: this.tab === 'fix' ? this.priority : null,
                kind: this.tab === 'fix' ? this.kind : null,
                q: this.search.trim() || null,
                page: this.first / PAGE + 1,
                size: PAGE
            })
            .pipe(finalize(() => (this.loading = false)))
            .subscribe((p) => (this.page = p));
    }

    onPage(event: TableLazyLoadEvent): void {
        if ((event.first ?? 0) === this.first) return;
        this.first = event.first ?? 0;
        this.loadItems();
    }

    onTab(tab: string | number | undefined): void {
        if (this.tab !== tab) this.page = null; // the last tab's rows are another shape
        this.tab = tab as PolicyTab;
        this.router.navigate([], { queryParams: { tab: this.tab }, replaceUrl: true });
        this.reset();
    }

    onSearch(): void {
        if (this.tab !== 'map') this.searchChanged.next();
    }

    reset(): void {
        this.first = 0;
        this.loadItems();
    }

    clearFilters(): void {
        this.search = '';
        this.priority = this.kind = null;
        this.mapFilter = 'all';
        this.reset();
    }

    get rows(): FindingRow[] {
        return (this.page?.items ?? []) as FindingRow[];
    }

    get requirements(): RequirementRow[] {
        return (this.page?.items ?? []) as RequirementRow[];
    }

    get kindOptions() {
        return (this.page?.options?.kind ?? []).map((k) => ({ label: kindText[k], value: k }));
    }

    /** Map rows after the filter and search; headings stay when one of their clauses is shown. */
    get mapRows(): MapClause[] {
        const all = this.map?.clauses ?? [];
        const words = this.search.trim().toLowerCase();
        const shown = (c: MapClause) =>
            c.status !== 'heading' && (this.mapFilter === 'all' || c.status === this.mapFilter) && (!words || `${c.number ?? ''} ${c.heading ?? ''} ${c.text ?? ''} ${c.regulations.join(' ')}`.toLowerCase().includes(words));
        const keep = new Set<number>();
        const byId = new Map(all.map((c) => [c.clause_id, c]));
        for (const c of all) {
            if (!shown(c)) continue;
            keep.add(c.clause_id);
            let p = c.parent_id;
            while (p && !keep.has(p)) {
                keep.add(p);
                p = byId.get(p)?.parent_id ?? null;
            }
        }
        return all.filter((c) => keep.has(c.clause_id));
    }

    get changeRows(): VersionChange[] {
        return (this.changes?.items ?? []).filter((x) => !this.outcomeFilter || x.outcome === this.outcomeFilter);
    }

    outcome(value: ChangeOutcome) {
        return this.outcomes.find((o) => o.value === value)!;
    }

    pickOutcome(value: ChangeOutcome): void {
        this.outcomeFilter = this.outcomeFilter === value ? null : value;
    }

    indent(c: MapClause): string {
        return `${Math.max(0, (c.level ?? 1) - 1) * 1.25}rem`;
    }

    toggle(c: MapClause): void {
        if (!c.duties.length) return;
        this.opened.has(c.clause_id) ? this.opened.delete(c.clause_id) : this.opened.add(c.clause_id);
    }

    get verdicts(): Partial<Record<string, number>> {
        return this.check?.summary?.verdicts ?? {};
    }

    get problems(): number {
        return this.check?.summary?.findings ?? 0;
    }

    get percent(): number {
        const c = this.check;
        if (!c) return 0;
        const done = c.step ?? 1;
        const part = c.progress.total ? (c.progress.done ?? 0) / c.progress.total : 0;
        return Math.min(100, Math.round(((done - 1 + part) / (STEPS.length - 1)) * 100));
    }

    /** The step being worked on: the one after the last finished. */
    get current(): number {
        return Math.min(STEPS.length, (this.check?.step ?? 1) + 1);
    }

    stepState(i: number): 'done' | 'now' | 'next' {
        if (!this.check || !isRunning(this.check.status)) return 'done';
        return i + 1 < this.current ? 'done' : i + 1 === this.current ? 'now' : 'next';
    }

    open(row: FindingRow): void {
        this.router.navigate(['/policy/regulation-checks/finding', row.finding_id]);
    }

    back(): void {
        this.router.navigate(['/policy/policy-checks']);
    }
}
