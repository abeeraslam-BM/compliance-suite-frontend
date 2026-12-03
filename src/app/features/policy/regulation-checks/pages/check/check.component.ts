import { CheckReferences } from '../../models/regulation-check.model';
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
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { SelectModule } from 'primeng/select';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TabsModule } from 'primeng/tabs';
import { TagModule } from 'primeng/tag';
import { ArticleDrawerComponent } from '../../components/article-drawer.component';
import { NotifyMeComponent } from '../../../components/notify-me.component';
import { StageBarComponent } from '../../../components/stage-bar.component';
import { ReviewProgressComponent } from '../../../components/review-progress.component';
import { InstructionFlagsComponent } from '../../../components/instruction-flags.component';
import { MissingDocumentsComponent } from '../../../components/missing-documents.component';
import { CheckNotificationService } from '../../../services/check-notifications.service';
import { CurrentUserService } from '@/core/services/current-user.service';
import { RegulationCheckApiService } from '../../services/regulation-check-api.service';
import { Changes, FindingRow, RetireRow, ItemsPage, RegulationCheck, RequirementRow, Tab } from '../../models/regulation-check.model';
import { actionText, isRunning, kindText, kindTone, priorityTone, statusText, statusTone } from '../../utils/regulation-check-display';

const PAGE = 50;

/** Screen 3: one check — live progress while running, counts, and the To fix / Covered / Out of scope tabs. */
@Component({
    selector: 'app-pc-regulation-check',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        RouterLink,
        ArticleDrawerComponent,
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
        SelectModule,
        TableModule,
        TabsModule,
        TagModule,
        ToggleSwitchModule
    ],
    templateUrl: './check.component.html'
})
export class RegulationCheckComponent implements OnInit, OnDestroy {
    private api = inject(RegulationCheckApiService);
    private currentUser = inject(CurrentUserService);
    cancelling = false;
    private notices = inject(CheckNotificationService);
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
    readonly actionText = actionText;
    readonly pageSize = PAGE;

    checkId = '';
    check: RegulationCheck | null = null;
    tab: Tab = 'fix';
    page: ItemsPage<FindingRow | RequirementRow> | null = null;
    changes: Changes | null = null;

    get retireRows(): RetireRow[] {
        return this.tab === 'retire' ? ((this.page?.items ?? []) as unknown as RetireRow[]) : [];
    }
    readonly changeText: Record<string, string> = { new: 'New', changed: 'Changed', removed: 'Removed' };
    readonly changeTone: Record<string, 'info' | 'warn' | 'secondary'> = { new: 'info', changed: 'warn', removed: 'secondary' };
    loading = true;
    first = 0;

    search = '';
    priority: string | null = null;
    owner: string | null = null;
    kind: string | null = null;
    hideScopeNote = false;

    ngOnInit(): void {
        this.checkId = this.route.snapshot.paramMap.get('id') ?? '';
        this.tab = (this.route.snapshot.queryParamMap.get('tab') as Tab) || 'fix';
        this.loadCheck();
        this.loadItems();
        this.searchChanged.pipe(debounceTime(300)).subscribe(() => this.reset());
        // while running: progress and the lists grow as each step finishes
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

    /** A17: stop this check (asks first); it ends as failed, "Cancelled by <you>". */
    cancelCheck(): void {
        if (!this.check || this.cancelling || !confirm('Stop this check? Work done so far is kept, but it will not finish.')) return;
        this.cancelling = true;
        this.api
            .cancel(this.check.check_id, this.currentUser.profile()?.name ?? 'Unknown user')
            .pipe(finalize(() => (this.cancelling = false)))
            .subscribe({ next: () => this.loadCheck(), error: () => this.loadCheck() });
    }

    private loadCheck(): void {
        this.api.check(this.checkId).subscribe((c) => {
            this.check = c;
            if (!isRunning(c.status)) this.notices.viewed(this.checkId); // seen: off the bell
        });
        this.api.references(this.checkId).subscribe((r) => (this.refs = r));
    }

    refs: CheckReferences | null = null;
    showAllRefs = false;
    readonly refKinds = [
        { value: 'repeals', label: 'Repeals', tone: 'danger' as const },
        { value: 'amends', label: 'Amends', tone: 'warn' as const },
        { value: 'extends', label: 'Extends', tone: 'info' as const },
        { value: 'refers', label: 'Refers to', tone: 'secondary' as const }
    ];

    refKind(value: string) {
        return this.refKinds.find((k) => k.value === value)!;
    }

    /** Repeals / amends always shown; plain mentions only when asked for. */
    get shownRefs() {
        const all = this.refs?.references ?? [];
        return this.showAllRefs ? all : all.filter((r) => r.kind !== 'refers' || r.regulation);
    }

    loadItems(spinner = true): void {
        if (spinner) this.loading = true;
        if (this.tab === 'changes') {
            this.api
                .changes(this.checkId)
                .pipe(finalize(() => (this.loading = false)))
                .subscribe((c) => (this.changes = c));
            return;
        }
        this.api
            .items(this.checkId, this.tab, {
                priority: this.tab === 'fix' ? this.priority : null,
                owner: this.tab === 'fix' ? this.owner : null,
                kind: this.tab === 'fix' ? this.kind : null,
                hide_scope_note: this.tab === 'fix' && this.hideScopeNote,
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
        if (this.tab !== tab) {
            this.page = null; // the last tab's rows are another shape: never draw them here
            this.changes = null;
        }
        this.tab = tab as Tab;
        this.router.navigate([], { queryParams: { tab: this.tab }, replaceUrl: true });
        this.reset();
    }

    onSearch(): void {
        this.searchChanged.next();
    }

    reset(): void {
        this.first = 0;
        this.loadItems();
    }

    clearFilters(): void {
        this.search = '';
        this.priority = this.owner = this.kind = null;
        this.reset();
    }

    get rows(): FindingRow[] {
        return (this.page?.items ?? []) as FindingRow[];
    }

    get requirements(): RequirementRow[] {
        return (this.page?.items ?? []) as RequirementRow[];
    }

    get kindOptions() {
        return (this.page?.options.kind ?? []).map((k) => ({ label: kindText[k], value: k }));
    }

    /** 0..100 for the progress bar: finished steps plus the share of the current one. */
    /** '159 statements read: 152 duties checked (3 covered, 89 gap ...), 5 information, 2 the same as another'. */
    /** D78: which version this is, and the others to switch to. */
    get latest() {
        return this.check?.versions?.[0];
    }

    get isLatest(): boolean {
        return !this.check?.versions?.length || this.latest?.check_id === this.check.check_id;
    }

    get versionOptions() {
        return (this.check?.versions ?? []).map((v, i) => ({
            value: v.check_id,
            label: `Version ${v.version}${i === 0 ? ' (latest)' : ''} · ${new Date(v.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · ${v.to_fix} to fix`
        }));
    }

    switchVersion(checkId: string): void {
        if (checkId && checkId !== this.checkId) {
            this.router.navigate(['/policy/regulation-checks', checkId]).then(() => {
                this.checkId = checkId;
                this.check = null;
                this.page = null;
                this.changes = null;
                this.loadCheck();
                this.reset();
            });
        }
    }

    /** The duties by verdict, for the coverage bar. */
    get coverage() {
        const v = this.check?.counts.requirements?.verdicts;
        if (!v) return [];
        const parts = [
            { key: 'covered', label: 'Covered', cls: 'bg-green-500' },
            { key: 'partial', label: 'Partial', cls: 'bg-orange-400' },
            { key: 'gap', label: 'Gap', cls: 'bg-red-500' },
            { key: 'conflict', label: 'Conflict', cls: 'bg-red-800' },
            { key: 'out_of_scope', label: 'Out of scope', cls: 'bg-surface-300 dark:bg-surface-600' }
        ];
        const total = parts.reduce((sum, p) => sum + (v[p.key] ?? 0), 0);
        return total ? parts.filter((p) => v[p.key]).map((p) => ({ ...p, n: v[p.key], pct: (v[p.key] / total) * 100 })) : [];
    }

    get readLine(): string {
        const r = this.check?.counts.requirements;
        if (!r || !r.all) return '';
        const v = Object.entries(r.verdicts)
            .filter(([, n]) => n)
            .map(([k, n]) => `${n} ${k.replace(/_/g, ' ')}`)
            .join(', ');
        const parts = [`${r.duties} obligations checked${v ? ` (${v})` : ''}`];
        if (r.information) parts.push(`${r.information} information, not checked`);
        if (r.merged) parts.push(`${r.merged} the same as another`);
        return `${r.all} statements read: ${parts.join(' · ')}`;
    }

    get percent(): number {
        const c = this.check;
        if (!c) return 0;
        const steps = c.steps.length - 1;
        const part = c.progress.total ? (c.progress.done ?? 0) / c.progress.total : 0;
        return Math.min(100, Math.round(((c.step - 1 + part) / steps) * 100));
    }

    stepState(i: number): 'done' | 'now' | 'next' {
        const c = this.check!;
        if (!isRunning(c.status)) return 'done';
        return i + 1 < c.step ? 'done' : i + 1 === c.step ? 'now' : 'next';
    }

    open(row: FindingRow): void {
        this.router.navigate(['/policy/regulation-checks/finding', row.finding_id]);
    }

    openId(findingId: string): void {
        this.router.navigate(['/policy/regulation-checks/finding', findingId]);
    }

    back(): void {
        this.router.navigate(['/policy/regulation-checks']);
    }
}
