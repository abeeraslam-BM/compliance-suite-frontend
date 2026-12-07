import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { TabsModule } from 'primeng/tabs';
import { TableModule } from 'primeng/table';
import { SelectModule } from 'primeng/select';
import { TooltipModule } from 'primeng/tooltip';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { DatePickerModule } from 'primeng/datepicker';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AnalyseButtonComponent } from '@/features/analysis/components/analyse-button/analyse-button.component';
import { RegulationAnalysesComponent } from '@/features/analysis/components/regulation-analyses/regulation-analyses.component';
import { DocumentViewerComponent } from '../../components/document-viewer/document-viewer.component';
import { ActiveVersionResponse, RegulationDetail, RegulationVersion, UpdateRegulationBody } from '../../models/regulatory.model';
import { CrawlerApiService } from '../../services/crawler-api.service';
import { acronymOf, apiErrorText, fmtDate, fmtDateTime, fmtNumber, toIsoDate } from '../../utils/display';
import { DiffResult, diffLines } from '../../utils/text-diff';

/** The fields the Edit dialog can change, in the API's own names. */
type EditKey = 'title' | 'category' | 'reference_no' | 'department' | 'published_date' | 'year' | 'document_url' | 'source_page_url' | 'status';
const EDIT_KEYS: EditKey[] = ['title', 'category', 'reference_no', 'department', 'published_date', 'year', 'document_url', 'source_page_url', 'status'];
type EditSnapshot = Record<EditKey, string | number | null>;

/**
 * One regulation record (GET /regulation/{id}): its fields and folder placement, the stored
 * document in the isolated viewer, and the version history (GET /regulation/{id}/versions and
 * /versions/active) with a side-by-side comparison of any two versions. The Edit dialog sends
 * only the changed fields to PUT /regulations/{id}; the per-row buttons in the Versions tab call
 * PATCH /regulation/{id}/versions/{version}/status.
 */
@Component({
    selector: 'app-regulation-detail',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        ReactiveFormsModule,
        RouterModule,
        ButtonModule,
        TagModule,
        TabsModule,
        TableModule,
        SelectModule,
        TooltipModule,
        DialogModule,
        InputTextModule,
        InputNumberModule,
        DatePickerModule,
        ConfirmDialogModule,
        DocumentViewerComponent,
        AnalyseButtonComponent,
        RegulationAnalysesComponent
    ],
    providers: [ConfirmationService],
    templateUrl: './regulation-detail.component.html'
})
export class RegulationDetailComponent implements OnInit {
    private api = inject(CrawlerApiService);
    private route = inject(ActivatedRoute);
    private toast = inject(MessageService);
    private confirm = inject(ConfirmationService);

    readonly id = signal<number>(0);
    readonly regulation = signal<RegulationDetail | null>(null);
    readonly loading = signal(true);
    readonly error = signal<string | null>(null);

    readonly versions = signal<RegulationVersion[]>([]);
    readonly versionsNote = signal<string | null>(null);
    readonly loadingVersions = signal(false);
    readonly viewedVersion = signal<RegulationVersion | null>(null);

    /** GET /regulation/{id}/versions/active: null when nothing is marked active (or the call failed). */
    readonly activeVersion = signal<ActiveVersionResponse['active_version']>(null);
    readonly hasVersioning = signal(false);
    /** The version id whose status is being changed right now, so only that row's button spins. */
    readonly settingVersion = signal<number | null>(null);

    /** Comparison: newer on the right, older on the left. */
    readonly compareFrom = signal<RegulationVersion | null>(null);
    readonly compareTo = signal<RegulationVersion | null>(null);
    readonly diff = computed<DiffResult | null>(() => {
        const a = this.compareFrom();
        const b = this.compareTo();
        if (!a || !b || a.version_id === b.version_id) return null;
        return diffLines(a.content_text, b.content_text);
    });

    // ── edit dialog ────────────────────────────────────────────────────
    readonly statusOptions = ['active', 'inactive'];
    readonly editOpen = signal(false);
    readonly saving = signal(false);
    readonly editForm = new FormGroup({
        title: new FormControl('', { nonNullable: true }),
        category: new FormControl('', { nonNullable: true }),
        reference_no: new FormControl('', { nonNullable: true }),
        department: new FormControl('', { nonNullable: true }),
        published_date: new FormControl<Date | null>(null),
        year: new FormControl<number | null>(null),
        document_url: new FormControl('', { nonNullable: true }),
        source_page_url: new FormControl('', { nonNullable: true }),
        status: new FormControl<string | null>(null)
    });
    /** The record's values when the dialog opened, in the shape sent to the API, to find what changed. */
    private editSnapshot: EditSnapshot | null = null;

    readonly fmtDate = fmtDate;
    readonly fmtDateTime = fmtDateTime;
    readonly fmtNumber = fmtNumber;
    readonly acronymOf = acronymOf;

    readonly docPath = computed(() => {
        const p = this.regulation()?.doc_path;
        if (!p) return [] as string[];
        if (Array.isArray(p)) return p;
        try {
            const parsed = JSON.parse(p);
            return Array.isArray(parsed) ? parsed : [String(p)];
        } catch {
            return [String(p)];
        }
    });

    readonly extraMeta = computed(() => {
        const m = this.regulation()?.extra_meta;
        if (!m || typeof m !== 'object') return [] as { key: string; value: string }[];
        return Object.entries(m as Record<string, unknown>).map(([key, value]) => ({ key, value: typeof value === 'string' ? value : JSON.stringify(value) }));
    });

    ngOnInit(): void {
        this.route.paramMap.subscribe((params) => {
            const id = Number(params.get('id'));
            this.id.set(id);
            this.load(id);
        });
    }

    load(id: number): void {
        this.loading.set(true);
        this.error.set(null);
        this.api.regulation(id).subscribe({
            next: (reg) => {
                this.regulation.set(reg);
                this.loading.set(false);
                this.loadVersions(id);
            },
            error: (err) => {
                this.error.set(apiErrorText(err, 'Regulation not found.'));
                this.loading.set(false);
            }
        });
    }

    /** Versions and the active version together; a failure of the active call leaves the list intact. */
    loadVersions(id: number): void {
        this.loadingVersions.set(true);
        forkJoin([this.api.versions(id, true), this.api.activeVersion(id).pipe(catchError(() => of(null)))]).subscribe({
            next: ([r, active]) => {
                this.versions.set(r.versions);
                this.versionsNote.set(r.note);
                this.activeVersion.set(active?.active_version ?? null);
                this.hasVersioning.set(active?.has_versioning ?? false);
                if (r.versions.length >= 2) {
                    this.compareTo.set(r.versions[0]);
                    this.compareFrom.set(r.versions[1]);
                }
                this.loadingVersions.set(false);
            },
            error: () => this.loadingVersions.set(false)
        });
    }

    versionLabel(v: RegulationVersion | null): string {
        if (!v) return '';
        return `#${v.version_id} · ${fmtDateTime(v.created_at)}${v.status ? ' · ' + v.status : ''}`;
    }

    // ── versions: set active / inactive ────────────────────────────────

    /** The row the API reports as active, or any row whose own status is active (the API lets several be). */
    isActive(v: RegulationVersion): boolean {
        return v.version_id === this.activeVersion()?.version_id || v.status === 'active';
    }

    confirmVersionStatus(v: RegulationVersion): void {
        const next: 'active' | 'inactive' = this.isActive(v) ? 'inactive' : 'active';
        const note = next === 'active' ? ' The API marks this row only; a version that is already active stays active until it is set inactive.' : '';
        this.confirm.confirm({
            header: next === 'active' ? 'Set version active' : 'Set version inactive',
            message: `Version #${v.version_id}, stored ${fmtDateTime(v.created_at)}, will be marked ${next}.${note}`,
            icon: 'pi pi-question-circle',
            acceptLabel: next === 'active' ? 'Set active' : 'Set inactive',
            rejectLabel: 'Cancel',
            acceptButtonProps: { severity: next === 'active' ? 'success' : 'warn' },
            rejectButtonProps: { severity: 'secondary', outlined: true },
            accept: () => this.setVersionStatus(v, next)
        });
    }

    setVersionStatus(v: RegulationVersion, status: 'active' | 'inactive'): void {
        const id = this.id();
        this.settingVersion.set(v.version_id);
        this.api.setVersionStatus(id, v.version_id, status).subscribe({
            next: (r) => {
                this.settingVersion.set(null);
                this.toast.add({ severity: 'success', summary: `Version ${r.status}`, detail: `Version #${r.version_id} is now ${r.status}.` });
                this.loadVersions(id);
            },
            error: (err) => {
                this.settingVersion.set(null);
                this.toast.add({ severity: 'error', summary: 'Status not changed', detail: apiErrorText(err) });
            }
        });
    }

    // ── edit dialog ────────────────────────────────────────────────────

    openEdit(): void {
        const reg = this.regulation();
        if (!reg) return;
        const published = reg.published_date ? new Date(reg.published_date) : null;
        const year = reg.year == null || reg.year === '' ? null : Number(reg.year);
        this.editForm.reset({
            title: reg.title ?? '',
            category: reg.category ?? '',
            reference_no: reg.reference_no ?? '',
            department: reg.department ?? '',
            published_date: published && !isNaN(published.getTime()) ? published : null,
            year: year != null && !isNaN(year) ? year : null,
            document_url: reg.document_url ?? '',
            source_page_url: reg.source_page_url ?? '',
            status: reg.status || null
        });
        this.editSnapshot = this.snapshotFromForm();
        this.editOpen.set(true);
    }

    /** The form as the API would receive it. Text fields send "" to clear (the API skips null). */
    private snapshotFromForm(): EditSnapshot {
        const v = this.editForm.getRawValue();
        return {
            title: v.title.trim(),
            category: v.category.trim(),
            reference_no: v.reference_no.trim(),
            department: v.department.trim(),
            published_date: toIsoDate(v.published_date) ?? '',
            year: v.year ?? null,
            document_url: v.document_url.trim(),
            source_page_url: v.source_page_url.trim(),
            status: v.status || null
        };
    }

    /** Only the fields that differ from the record as it was when the dialog opened. */
    changedFields(): UpdateRegulationBody {
        const before = this.editSnapshot;
        const now = this.snapshotFromForm();
        const body: Record<string, string | number | null> = {};
        for (const key of EDIT_KEYS) {
            if (!before || before[key] !== now[key]) body[key] = now[key];
        }
        return body as UpdateRegulationBody;
    }

    saveEdit(): void {
        const reg = this.regulation();
        if (!reg || this.saving()) return;
        const body = this.changedFields();
        if (!body.title && body.title !== undefined) {
            this.toast.add({ severity: 'warn', summary: 'Not saved', detail: 'The title cannot be empty.' });
            return;
        }
        const keys = Object.keys(body);
        if (!keys.length) {
            this.toast.add({ severity: 'info', summary: 'Nothing changed', detail: 'No field differs from the stored record.' });
            this.editOpen.set(false);
            return;
        }
        this.saving.set(true);
        this.api.updateRegulation(reg.id, body).subscribe({
            next: (r) => {
                this.saving.set(false);
                this.editOpen.set(false);
                const changed = r.updated?.length ? r.updated.join(', ') : keys.join(', ');
                this.toast.add({ severity: 'success', summary: 'Regulation saved', detail: `${reg.ref_key || reg.id}: ${changed} updated.` });
                this.load(reg.id);
            },
            error: (err) => {
                this.saving.set(false);
                this.toast.add({ severity: 'error', summary: 'Not saved', detail: apiErrorText(err) });
            }
        });
    }
}
