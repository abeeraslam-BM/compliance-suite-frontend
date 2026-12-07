import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, interval } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TabsModule } from 'primeng/tabs';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { InputTextModule } from 'primeng/inputtext';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { TooltipModule } from 'primeng/tooltip';
import { ProgressBarModule } from 'primeng/progressbar';
import { MessageModule } from 'primeng/message';
import { DrawerModule } from 'primeng/drawer';
import { MenuModule } from 'primeng/menu';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MenuItem, MessageService } from 'primeng/api';
import { Activity, Disposition, ExportFormat, ExportTable, FlagsResponse, FrequencyType, JobView, Page, Priority, RequirementDetail, RequirementRow, SectionsResponse } from '../../models/analysis.model';
import { Uc15ApiService } from '../../services/uc15-api.service';
import { uc15ErrorText } from '../../utils/uc15-errors';
import { DISPOSITION_LABEL, dispositionLabel, dispositionSeverity, fmtCost, fmtDateTime, fmtElapsed, isLive, prioritySeverity, progressPercent, progressText, stateLabel, stateSeverity } from '../../utils/analysis-display';

/** How often the job is read again while it's queued or running. */
const POLL_MS = 5000;
/** Rows per page in the requirement and activity tables (UC-15's default page). */
const PAGE_SIZE = 50;

type DetailTab = 'requirements' | 'activities' | 'flags' | 'sections';
type ReviewFilter = 'all' | 'yes' | 'no';

/**
 * One analysis (GET /v1/analyses/{job_id}): state and progress while it runs (polled quietly), then
 * the AI notice, the summary counts and four tabs read a page at a time: Requirements, Activities,
 * Flags and Sections. A requirement opens a side panel with its source text and its activity.
 * Export to Excel, CSV or JSON as UC-15 builds them (each carries the AI notice). All calls are
 * quiet; the screen shows UC-15's own message (uc15ErrorText), because the suite's error toast
 * can't read UC-15's error shape.
 */
@Component({
    selector: 'app-analysis-detail',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        RouterModule,
        ButtonModule,
        TableModule,
        TagModule,
        TabsModule,
        SelectModule,
        SelectButtonModule,
        InputTextModule,
        IconFieldModule,
        InputIconModule,
        TooltipModule,
        ProgressBarModule,
        MessageModule,
        DrawerModule,
        MenuModule,
        ConfirmDialogModule
    ],
    providers: [ConfirmationService],
    templateUrl: './analysis-detail.component.html'
})
export class AnalysisDetailComponent implements OnInit {
    private api = inject(Uc15ApiService);
    private route = inject(ActivatedRoute);
    private toast = inject(MessageService);
    private confirm = inject(ConfirmationService);
    private destroyRef = inject(DestroyRef);

    readonly pageSize = PAGE_SIZE;
    jobId = '';

    // ── the job ─────────────────────────────────────────────────────────
    readonly job = signal<JobView | null>(null);
    readonly loading = signal(true);
    readonly error = signal<string | null>(null);
    /** 410: the result was deleted after the retention period. */
    readonly gone = signal<string | null>(null);
    readonly cancelling = signal(false);
    readonly exporting = signal(false);

    readonly isDone = computed(() => this.job()?.state === 'done' && !this.gone());
    readonly hasActivities = computed(() => this.job()?.kind !== 'requirements');

    tab: DetailTab = 'requirements';

    // ── requirements ────────────────────────────────────────────────────
    readonly reqPage = signal<Page<RequirementRow> | null>(null);
    readonly reqLoading = signal(false);
    readonly reqError = signal<string | null>(null);
    reqFirst = 0;
    reqQuery = '';
    reqDisposition: Disposition | null = null;
    reqType: string | null = null;
    reqReview: ReviewFilter = 'all';
    reqDocument: string | null = null;
    private readonly reqSearch = new Subject<void>();
    /** Types and documents seen so far, for the filters (UC-15 doesn't list them separately). */
    readonly seenTypes = signal<string[]>([]);
    readonly seenDocuments = signal<string[]>([]);

    readonly dispositionOptions = [{ label: 'All dispositions', value: null }, ...(Object.keys(DISPOSITION_LABEL) as Disposition[]).map((value) => ({ label: `${value}: ${DISPOSITION_LABEL[value]}`, value }))];
    readonly reviewOptions = [
        { label: 'All', value: 'all' },
        { label: 'Needs review', value: 'yes' },
        { label: 'No review', value: 'no' }
    ];
    readonly typeOptions = computed(() => [{ label: 'All types', value: null }, ...this.seenTypes().map((t) => ({ label: t, value: t }))]);
    readonly documentOptions = computed(() => [{ label: 'All documents', value: null }, ...this.seenDocuments().map((d) => ({ label: d, value: d }))]);

    // ── activities ──────────────────────────────────────────────────────
    readonly actPage = signal<Page<Activity> | null>(null);
    readonly actLoading = signal(false);
    readonly actError = signal<string | null>(null);
    actFirst = 0;
    actNeeded = true;
    actPriority: Priority | null = null;
    actFrequency: FrequencyType | null = null;
    actDepartment = '';
    private readonly actSearch = new Subject<void>();
    private actLoaded = false;

    readonly neededOptions = [
        { label: 'Activities needed', value: true },
        { label: 'No activity', value: false }
    ];
    readonly priorityOptions = [{ label: 'All priorities', value: null }, ...(['High', 'Medium', 'Low'] as Priority[]).map((value) => ({ label: value, value }))];
    readonly frequencyOptions = [{ label: 'All frequencies', value: null }, ...(['One-Time', 'Recurring', 'Event-Driven'] as FrequencyType[]).map((value) => ({ label: value, value }))];

    // ── flags and sections (read once, when their tab first opens) ──────
    readonly flags = signal<FlagsResponse | null>(null);
    readonly flagsLoading = signal(false);
    readonly flagsError = signal<string | null>(null);
    readonly sections = signal<SectionsResponse | null>(null);
    readonly sectionsLoading = signal(false);
    readonly sectionsError = signal<string | null>(null);

    // ── the requirement side panel ──────────────────────────────────────
    panelOpen = false;
    readonly detail = signal<RequirementDetail | null>(null);
    readonly detailLoading = signal(false);
    readonly detailError = signal<string | null>(null);
    showSource = false;

    readonly exportItems: MenuItem[] = [
        { label: 'Excel (requirements and activities)', icon: 'pi pi-file-excel', command: () => this.download('xlsx') },
        { label: 'CSV: requirements', icon: 'pi pi-file', command: () => this.download('csv', 'requirements') },
        { label: 'CSV: activities', icon: 'pi pi-file', command: () => this.download('csv', 'activities') },
        { label: 'JSON (the whole result)', icon: 'pi pi-code', command: () => this.download('json') }
    ];

    readonly stateLabel = stateLabel;
    readonly stateSeverity = stateSeverity;
    readonly progressText = progressText;
    readonly progressPercent = progressPercent;
    readonly fmtDateTime = fmtDateTime;
    readonly fmtElapsed = fmtElapsed;
    readonly fmtCost = fmtCost;
    readonly isLive = isLive;
    readonly dispositionLabel = dispositionLabel;
    readonly dispositionSeverity = dispositionSeverity;
    readonly prioritySeverity = prioritySeverity;

    ngOnInit(): void {
        this.reqSearch.pipe(debounceTime(350), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reqFiltersChanged());
        this.actSearch.pipe(debounceTime(350), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.actFiltersChanged());
        this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((p) => {
            this.jobId = p.get('jobId') ?? '';
            this.reset();
            this.loadJob();
        });
        interval(POLL_MS)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => {
                const j = this.job();
                if (j && isLive(j.state)) this.loadJob(true);
            });
    }

    // ── the job ─────────────────────────────────────────────────────────

    /** Reads the job view; when it has just finished, the first page of requirements follows. */
    loadJob(background = false): void {
        if (!background) {
            this.loading.set(true);
            this.error.set(null);
        }
        const wasDone = this.job()?.state === 'done';
        this.api.analysis(this.jobId, { quiet: true }).subscribe({
            next: (view) => {
                this.job.set(view);
                this.loading.set(false);
                this.error.set(null);
                if (view.state === 'done' && !wasDone) this.loadRequirements();
            },
            error: (err) => {
                this.loading.set(false);
                if (err instanceof HttpErrorResponse && err.status === 410) {
                    this.gone.set(uc15ErrorText(err));
                    return;
                }
                if (!background) this.error.set(uc15ErrorText(err));
            }
        });
    }

    titleOf(): string {
        const j = this.job();
        return j?.title || j?.reference || 'Untitled analysis';
    }

    askCancel(): void {
        const j = this.job();
        if (!j) return;
        this.confirm.confirm({
            header: 'Cancel analysis',
            message: j.state === 'queued' ? `"${this.titleOf()}" has not started and will be removed from the queue.` : `"${this.titleOf()}" stops before its next model call.`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Cancel analysis',
            rejectLabel: 'Keep running',
            acceptButtonProps: { severity: 'danger' },
            rejectButtonProps: { severity: 'secondary', outlined: true },
            accept: () => {
                this.cancelling.set(true);
                this.api.cancel(this.jobId, { quiet: true }).subscribe({
                    next: () => {
                        this.cancelling.set(false);
                        this.toast.add({ severity: 'success', summary: j.state === 'queued' ? 'Analysis cancelled' : 'Cancel requested', detail: this.titleOf() });
                        this.loadJob(true);
                    },
                    error: (err) => {
                        this.cancelling.set(false);
                        this.toast.add({ severity: 'error', summary: 'The analysis service refused', detail: uc15ErrorText(err) });
                    }
                });
            }
        });
    }

    onTabChange(value: string | number | undefined): void {
        this.tab = (value as DetailTab) ?? 'requirements';
        if (this.tab === 'activities' && !this.actLoaded) this.loadActivities();
        if (this.tab === 'flags' && !this.flags() && !this.flagsLoading()) this.loadFlags();
        if (this.tab === 'sections' && !this.sections() && !this.sectionsLoading()) this.loadSections();
    }

    // ── requirements ────────────────────────────────────────────────────

    onReqPage(event: TableLazyLoadEvent): void {
        const first = event.first ?? 0;
        if (first === this.reqFirst && this.reqPage()) return;
        this.reqFirst = first;
        this.loadRequirements();
    }

    reqQueryChanged(): void {
        this.reqSearch.next();
    }

    reqFiltersChanged(): void {
        this.reqFirst = 0;
        this.loadRequirements();
    }

    clearReqFilters(): void {
        this.reqQuery = '';
        this.reqDisposition = null;
        this.reqType = null;
        this.reqReview = 'all';
        this.reqDocument = null;
        this.reqFiltersChanged();
    }

    get reqFiltered(): boolean {
        return !!(this.reqQuery.trim() || this.reqDisposition || this.reqType || this.reqReview !== 'all' || this.reqDocument);
    }

    loadRequirements(): void {
        this.reqLoading.set(true);
        this.reqError.set(null);
        const filters = {
            page: Math.floor(this.reqFirst / PAGE_SIZE) + 1,
            size: PAGE_SIZE,
            q: this.reqQuery.trim() || undefined,
            disposition: this.reqDisposition,
            type: this.reqType,
            review: this.reqReview === 'all' ? null : this.reqReview === 'yes',
            document: this.reqDocument
        };
        this.api.requirements(this.jobId, filters, { quiet: true }).subscribe({
            next: (page) => {
                this.reqPage.set(page);
                this.reqLoading.set(false);
                this.remember(page.items);
            },
            error: (err) => this.readFailed(err, this.reqLoading, this.reqError)
        });
    }

    // ── activities ──────────────────────────────────────────────────────

    onActPage(event: TableLazyLoadEvent): void {
        const first = event.first ?? 0;
        if (first === this.actFirst && this.actPage()) return;
        this.actFirst = first;
        this.loadActivities();
    }

    actDepartmentChanged(): void {
        this.actSearch.next();
    }

    actFiltersChanged(): void {
        this.actFirst = 0;
        this.loadActivities();
    }

    loadActivities(): void {
        this.actLoaded = true;
        this.actLoading.set(true);
        this.actError.set(null);
        const filters = {
            page: Math.floor(this.actFirst / PAGE_SIZE) + 1,
            size: PAGE_SIZE,
            needed: this.actNeeded,
            priority: this.actNeeded ? this.actPriority : null,
            frequency_type: this.actNeeded ? this.actFrequency : null,
            department: this.actNeeded ? this.actDepartment.trim() || null : null
        };
        this.api.activities(this.jobId, filters, { quiet: true }).subscribe({
            next: (page) => {
                this.actPage.set(page);
                this.actLoading.set(false);
            },
            error: (err) => this.readFailed(err, this.actLoading, this.actError)
        });
    }

    // ── flags and sections ──────────────────────────────────────────────

    loadFlags(): void {
        this.flagsLoading.set(true);
        this.flagsError.set(null);
        this.api.flags(this.jobId, { quiet: true }).subscribe({
            next: (f) => {
                this.flags.set(f);
                this.flagsLoading.set(false);
            },
            error: (err) => this.readFailed(err, this.flagsLoading, this.flagsError)
        });
    }

    loadSections(): void {
        this.sectionsLoading.set(true);
        this.sectionsError.set(null);
        this.api.sections(this.jobId, { quiet: true }).subscribe({
            next: (s) => {
                this.sections.set(s);
                this.sectionsLoading.set(false);
            },
            error: (err) => this.readFailed(err, this.sectionsLoading, this.sectionsError)
        });
    }

    /** Sections analysed this run, of all sections compared. */
    analysedCount(): number {
        return (this.sections()?.sections ?? []).filter((s) => s.analysed).length;
    }

    // ── the requirement side panel ──────────────────────────────────────

    openRequirement(localId: string | null | undefined): void {
        if (!localId) return;
        this.panelOpen = true;
        this.showSource = false;
        this.detail.set(null);
        this.detailError.set(null);
        this.detailLoading.set(true);
        this.api.requirement(this.jobId, localId, { quiet: true }).subscribe({
            next: (d) => {
                this.detail.set(d);
                this.detailLoading.set(false);
            },
            error: (err) => this.readFailed(err, this.detailLoading, this.detailError)
        });
    }

    // ── export ──────────────────────────────────────────────────────────

    download(format: ExportFormat, table: ExportTable = 'requirements'): void {
        this.exporting.set(true);
        this.api.export(this.jobId, format, table, { quiet: true }).subscribe({
            next: (file) => {
                this.exporting.set(false);
                const url = URL.createObjectURL(file.blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = file.fileName;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            },
            error: async (err) => {
                this.exporting.set(false);
                this.toast.add({ severity: 'error', summary: 'Export failed', detail: await blobErrorText(err) });
            }
        });
    }

    // ── helpers ─────────────────────────────────────────────────────────

    private reset(): void {
        this.job.set(null);
        this.gone.set(null);
        this.error.set(null);
        this.tab = 'requirements';
        this.reqPage.set(null);
        this.reqFirst = 0;
        this.actPage.set(null);
        this.actFirst = 0;
        this.actLoaded = false;
        this.flags.set(null);
        this.sections.set(null);
        this.seenTypes.set([]);
        this.seenDocuments.set([]);
        this.panelOpen = false;
    }

    /** Adds this page's types and documents to the filter lists. */
    private remember(rows: RequirementRow[]): void {
        const add = (current: string[], values: (string | null | undefined)[]) => {
            const all = new Set(current);
            values.forEach((v) => v && all.add(v));
            return [...all].sort((a, b) => a.localeCompare(b));
        };
        this.seenTypes.update((t) =>
            add(
                t,
                rows.map((r) => r.requirement_type)
            )
        );
        this.seenDocuments.update((d) =>
            add(
                d,
                rows.map((r) => r.source_document)
            )
        );
    }

    /** A failed read: 410 marks the whole result as deleted; anything else shows UC-15's message in place. */
    private readFailed(err: unknown, loading: { set(v: boolean): void }, error: { set(v: string | null): void }): void {
        loading.set(false);
        if (err instanceof HttpErrorResponse && err.status === 410) {
            this.gone.set(uc15ErrorText(err));
            return;
        }
        error.set(uc15ErrorText(err));
    }
}

/** UC-15's message from a failed export: the error body arrives as a Blob because the call asks for a file. */
async function blobErrorText(err: unknown): Promise<string> {
    if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
        try {
            const body = JSON.parse(await err.error.text());
            const copy = new HttpErrorResponse({ error: body, status: err.status, statusText: err.statusText, url: err.url ?? undefined });
            return uc15ErrorText(copy);
        } catch {
            /* not JSON: fall back below */
        }
    }
    return uc15ErrorText(err);
}
