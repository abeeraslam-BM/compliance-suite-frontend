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
import { InputTextModule } from 'primeng/inputtext';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { TooltipModule } from 'primeng/tooltip';
import { MessageModule } from 'primeng/message';
import { MenuModule } from 'primeng/menu';
import { MenuItem, MessageService } from 'primeng/api';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { AuthService } from '@/core/services/auth.service';
import { ExportFormat, RegisterActivityFilters, FrequencyType, Page, RegisterActivityRow, RegisterFilterValues, RegisterSource } from '../../models/analysis.model';
import { Uc15ApiService } from '../../services/uc15-api.service';
import { uc15BlobErrorText, uc15ErrorText } from '../../utils/uc15-errors';
import { saveFile } from '../../utils/save-file';
import { AI_NOTICE, dispositionLabel, dispositionSeverity, prioritySeverity } from '../../utils/analysis-display';
import { RegisterRequirementPanelComponent } from '../../components/register-requirement-panel/register-requirement-panel.component';

/** Rows per page (UC-15's default page). */
const PAGE_SIZE = 50;

const FREQUENCY_TYPES: FrequencyType[] = ['One-Time', 'Recurring', 'Event-Driven'];

/**
 * The Activity Register: every current activity (only those where the bank must act are kept) across
 * every analysed regulation, from UC-15's own database (GET /v1/register/activities), a page at a time,
 * with the filter values the register offers (GET /v1/register/filters). The filters live in the address
 * bar. A row opens its requirement in the register side panel. All calls are quiet (uc15ErrorText).
 */
@Component({
    selector: 'app-activity-register',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, TableModule, TagModule, SelectModule, InputTextModule, IconFieldModule, InputIconModule, TooltipModule, MessageModule, MenuModule, RegisterRequirementPanelComponent],
    templateUrl: './activity-register.component.html'
})
export class ActivityRegisterComponent implements OnInit {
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

    // ── what the register holds ─────────────────────────────────────────
    readonly values = signal<RegisterFilterValues | null>(null);
    readonly valuesLoading = signal(true);
    readonly valuesError = signal<string | null>(null);

    readonly isEmpty = computed(() => this.values()?.regulations.length === 0);
    readonly totalActivities = computed(() => (this.values()?.regulations ?? []).reduce((n, r) => n + r.activities, 0));

    readonly regulationOptions = computed(() => [
        { label: 'All regulations', value: null },
        ...(this.values()?.regulations ?? []).filter((r) => r.activities > 0).map((r) => ({ label: r.title || r.reference || `Regulation ${r.regulation_id}`, value: r.regulation_id, regulator: r.regulator }))
    ]);
    readonly regulatorOptions = computed(() => [{ label: 'All regulators', value: null }, ...(this.values()?.regulators ?? []).map((v) => ({ label: v, value: v }))]);
    readonly priorityOptions = computed(() => [{ label: 'All priorities', value: null }, ...(this.values()?.priorities ?? []).map((v) => ({ label: v, value: v }))]);
    readonly frequencyOptions = computed(() => [{ label: 'All frequencies', value: null }, ...(this.values()?.frequency_types ?? []).map((v) => ({ label: v, value: v }))]);
    readonly departmentOptions = computed(() => [{ label: 'All departments', value: null }, ...(this.values()?.departments ?? []).map((v) => ({ label: v, value: v }))]);
    readonly hasUploads = computed(() => (this.values()?.regulations ?? []).some((r) => r.source === 'upload'));
    readonly sourceOptions = [
        { label: 'All sources', value: null },
        { label: 'Library', value: 'library' },
        { label: 'Uploaded', value: 'upload' }
    ];

    // ── the table ───────────────────────────────────────────────────────
    readonly page = signal<Page<RegisterActivityRow> | null>(null);
    readonly loading = signal(false);
    readonly error = signal<string | null>(null);
    first = 0;
    query = '';
    regulationId: number | null = null;
    regulator: string | null = null;
    source: RegisterSource | null = null;
    priority: string | null = null;
    frequencyType: FrequencyType | null = null;
    department: string | null = null;
    private readonly search = new Subject<void>();

    // ── the side panel (the activity's requirement) ─────────────────────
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
        this.priority = null;
        this.frequencyType = null;
        this.department = null;
        this.filtersChanged();
    }

    get filtered(): boolean {
        return !!(this.query.trim() || this.regulationId != null || this.regulator || this.source || this.priority || this.frequencyType || this.department);
    }

    /** The filters on screen, as the list and the export send them. */
    filters(): RegisterActivityFilters {
        return {
            q: this.query.trim() || null,
            regulation_id: this.regulationId,
            regulator: this.regulator,
            source: this.source,
            priority: this.priority,
            frequency_type: this.frequencyType,
            department: this.department
        };
    }

    load(): void {
        this.loading.set(true);
        this.error.set(null);
        this.api.registerActivities({ ...this.filters(), page: Math.floor(this.first / PAGE_SIZE) + 1, size: PAGE_SIZE }, { quiet: true }).subscribe({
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

    open(row: RegisterActivityRow): void {
        this.panelId.set(row.requirement_id);
        this.panelOpen = true;
    }

    // ── export ──────────────────────────────────────────────────────────

    /** The Activity Register as a file, under the filters on screen (UC-15 adds the AI notice). */
    download(format: ExportFormat): void {
        this.exporting.set(true);
        this.api.registerExport('activities', format, this.filters(), { quiet: true }).subscribe({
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
        this.priority = q.get('priority');
        this.frequencyType = FREQUENCY_TYPES.find((f) => f === q.get('frequency_type')) ?? null;
        this.department = q.get('department');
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
            priority: this.priority,
            frequency_type: this.frequencyType,
            department: this.department,
            page: page > 1 ? page : null
        };
        this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
    }
}
