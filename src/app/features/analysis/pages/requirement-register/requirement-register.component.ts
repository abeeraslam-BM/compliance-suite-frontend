import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Params, Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { InputTextModule } from 'primeng/inputtext';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { TooltipModule } from 'primeng/tooltip';
import { MessageModule } from 'primeng/message';
import { MenuModule } from 'primeng/menu';
import { MenuItem, MessageService } from 'primeng/api';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { AuthService } from '@/core/services/auth.service';
import { ExportFormat, RegisterRequirementFilters, Disposition, Page, RegisterFilterValues, RegisterRequirementRow, RegisterSource } from '../../models/analysis.model';
import { Uc15ApiService } from '../../services/uc15-api.service';
import { uc15BlobErrorText, uc15ErrorText } from '../../utils/uc15-errors';
import { saveFile } from '../../utils/save-file';
import { AI_NOTICE, DISPOSITION_LABEL, dispositionLabel, dispositionSeverity, prioritySeverity } from '../../utils/analysis-display';
import { RegisterRequirementPanelComponent } from '../../components/register-requirement-panel/register-requirement-panel.component';

/** Rows per page (UC-15's default page). */
const PAGE_SIZE = 50;

type ReviewFilter = 'all' | 'yes' | 'no';

/**
 * The Requirement Register: every current requirement across every analysed regulation, from UC-15's own
 * database (GET /v1/register/requirements), read a page at a time with the filters the register offers
 * (GET /v1/register/filters). The filters live in the address bar, so a filtered view can be linked
 * (the library's "View in register" opens it with `regulation_id`) and survives a refresh. A row opens
 * the register side panel. All calls are quiet; the screen shows UC-15's own message (uc15ErrorText).
 */
@Component({
    selector: 'app-requirement-register',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        RouterModule,
        ButtonModule,
        TableModule,
        TagModule,
        SelectModule,
        SelectButtonModule,
        InputTextModule,
        IconFieldModule,
        InputIconModule,
        TooltipModule,
        MessageModule,
        MenuModule,
        RegisterRequirementPanelComponent
    ],
    templateUrl: './requirement-register.component.html'
})
export class RequirementRegisterComponent implements OnInit {
    private api = inject(Uc15ApiService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private destroyRef = inject(DestroyRef);
    private toast = inject(MessageService);

    readonly pageSize = PAGE_SIZE;
    readonly notice = AI_NOTICE;
    private auth = inject(AuthService);
    readonly canAdd = this.auth.hasPermission(PERMISSIONS.uc15AnalysisAdd);
    readonly canExport = this.auth.hasPermission(PERMISSIONS.uc15AnalysisExport);
    readonly exporting = signal(false);
    readonly exportItems: MenuItem[] = [
        { label: 'Excel', icon: 'pi pi-file-excel', command: () => this.download('xlsx') },
        { label: 'CSV', icon: 'pi pi-file', command: () => this.download('csv') },
        { label: 'JSON', icon: 'pi pi-code', command: () => this.download('json') }
    ];

    // ── what the register holds (the filter values and the counters) ────
    readonly values = signal<RegisterFilterValues | null>(null);
    readonly valuesLoading = signal(true);
    /** The register can't be read at all (storage off, service down): no table. */
    readonly valuesError = signal<string | null>(null);
    readonly toReview = signal<number | null>(null);

    readonly isEmpty = computed(() => this.values()?.regulations.length === 0);
    readonly totals = computed(() => {
        const regs = this.values()?.regulations ?? [];
        return { regulations: regs.length, requirements: regs.reduce((n, r) => n + r.requirements, 0), activities: regs.reduce((n, r) => n + r.activities, 0) };
    });

    readonly regulationOptions = computed(() => [
        { label: 'All regulations', value: null },
        ...(this.values()?.regulations ?? []).map((r) => ({ label: r.title || r.reference || `Regulation ${r.regulation_id}`, value: r.regulation_id, regulator: r.regulator }))
    ]);
    readonly regulatorOptions = computed(() => [{ label: 'All regulators', value: null }, ...(this.values()?.regulators ?? []).map((v) => ({ label: v, value: v }))]);
    readonly typeOptions = computed(() => [{ label: 'All types', value: null }, ...(this.values()?.types ?? []).map((v) => ({ label: v, value: v }))]);
    readonly natureOptions = computed(() => [{ label: 'All natures', value: null }, ...(this.values()?.natures ?? []).map((v) => ({ label: v, value: v }))]);
    readonly dispositionOptions = computed(() => [{ label: 'All dispositions', value: null }, ...(this.values()?.dispositions ?? []).map((d) => ({ label: `${d}: ${DISPOSITION_LABEL[d] ?? d}`, value: d }))]);
    readonly hasUploads = computed(() => (this.values()?.regulations ?? []).some((r) => r.source === 'upload'));
    readonly sourceOptions = [
        { label: 'All sources', value: null },
        { label: 'Library', value: 'library' },
        { label: 'Uploaded', value: 'upload' }
    ];
    readonly reviewOptions = [
        { label: 'All', value: 'all' },
        { label: 'Needs review', value: 'yes' },
        { label: 'No review', value: 'no' }
    ];

    // ── the table ───────────────────────────────────────────────────────
    readonly page = signal<Page<RegisterRequirementRow> | null>(null);
    readonly loading = signal(false);
    readonly error = signal<string | null>(null);
    first = 0;
    query = '';
    regulationId: number | null = null;
    regulator: string | null = null;
    source: RegisterSource | null = null;
    type: string | null = null;
    disposition: Disposition | null = null;
    nature: string | null = null;
    review: ReviewFilter = 'all';
    private readonly search = new Subject<void>();

    // ── the side panel ──────────────────────────────────────────────────
    panelOpen = false;
    readonly panelId = signal<number | null>(null);

    readonly dispositionLabel = dispositionLabel;
    readonly dispositionSeverity = dispositionSeverity;
    readonly prioritySeverity = prioritySeverity;

    ngOnInit(): void {
        this.fromAddress(this.route.snapshot.queryParamMap);
        this.search.pipe(debounceTime(350), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.filtersChanged());
        this.loadValues();
    }

    loadValues(): void {
        this.valuesLoading.set(true);
        this.valuesError.set(null);
        this.api.registerFilters({ quiet: true }).subscribe({
            next: (v) => {
                this.values.set(v);
                this.valuesLoading.set(false);
                // the table's first page loads when it appears (its lazy load on init); a reload reads it again
                if (v.regulations.length) this.loadToReview();
                if (this.page()) this.load();
            },
            error: (err) => {
                this.valuesLoading.set(false);
                this.valuesError.set(uc15ErrorText(err));
            }
        });
    }

    onPage(event: TableLazyLoadEvent): void {
        const first = event.first ?? 0;
        if (first === this.first && this.page()) return;
        this.first = first;
        this.toAddress();
        this.load();
    }

    queryChanged(): void {
        this.search.next();
    }

    filtersChanged(): void {
        this.first = 0;
        this.toAddress();
        this.load();
    }

    clearFilters(): void {
        this.query = '';
        this.regulationId = null;
        this.regulator = null;
        this.source = null;
        this.type = null;
        this.disposition = null;
        this.nature = null;
        this.review = 'all';
        this.filtersChanged();
    }

    get filtered(): boolean {
        return !!(this.query.trim() || this.regulationId != null || this.regulator || this.source || this.type || this.disposition || this.nature || this.review !== 'all');
    }

    /** The filters on screen, as the list and the export send them. */
    filters(): RegisterRequirementFilters {
        return {
            q: this.query.trim() || null,
            regulation_id: this.regulationId,
            regulator: this.regulator,
            source: this.source,
            type: this.type,
            disposition: this.disposition,
            nature: this.nature,
            review: this.review === 'all' ? null : this.review === 'yes'
        };
    }

    load(): void {
        this.loading.set(true);
        this.error.set(null);
        this.api.registerRequirements({ ...this.filters(), page: Math.floor(this.first / PAGE_SIZE) + 1, size: PAGE_SIZE }, { quiet: true }).subscribe({
            next: (p) => {
                this.page.set(p);
                this.loading.set(false);
            },
            error: (err) => {
                this.loading.set(false);
                this.error.set(uc15ErrorText(err));
            }
        });
    }

    /** How many current requirements need a person's check, for the counter (one row is enough to get the total). */
    private loadToReview(): void {
        this.api.registerRequirements({ review: true, size: 1 }, { quiet: true }).subscribe({
            next: (p) => this.toReview.set(p.total),
            error: () => this.toReview.set(null)
        });
    }

    open(row: RegisterRequirementRow): void {
        this.panelId.set(row.requirement_id);
        this.panelOpen = true;
    }

    // ── export ──────────────────────────────────────────────────────────

    /** The Requirement Register as a file, under the filters on screen (UC-15 adds the AI notice). */
    download(format: ExportFormat): void {
        this.exporting.set(true);
        this.api.registerExport('requirements', format, this.filters(), { quiet: true }).subscribe({
            next: (file) => {
                this.exporting.set(false);
                saveFile(file);
            },
            error: async (err) => {
                this.exporting.set(false);
                this.toast.add({ severity: 'error', summary: 'Export failed', detail: await uc15BlobErrorText(err) });
            }
        });
    }

    // ── the address bar ─────────────────────────────────────────────────

    private fromAddress(q: { get(name: string): string | null }): void {
        const num = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null);
        this.query = q.get('q') ?? '';
        this.regulationId = num(q.get('regulation_id'));
        this.regulator = q.get('regulator');
        this.source = (['library', 'upload'] as const).find((s) => s === q.get('source')) ?? null;
        this.type = q.get('type');
        this.disposition = (Object.keys(DISPOSITION_LABEL) as Disposition[]).find((d) => d === q.get('disposition')) ?? null;
        this.nature = q.get('nature');
        this.review = q.get('review') === 'true' ? 'yes' : q.get('review') === 'false' ? 'no' : 'all';
        const page = num(q.get('page'));
        this.first = page && page > 1 ? (page - 1) * PAGE_SIZE : 0;
    }

    private toAddress(): void {
        const page = Math.floor(this.first / PAGE_SIZE) + 1;
        const queryParams: Params = {
            q: this.query.trim() || null,
            regulation_id: this.regulationId,
            regulator: this.regulator,
            source: this.source,
            type: this.type,
            disposition: this.disposition,
            nature: this.nature,
            review: this.review === 'all' ? null : this.review === 'yes',
            page: page > 1 ? page : null
        };
        this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
    }
}
