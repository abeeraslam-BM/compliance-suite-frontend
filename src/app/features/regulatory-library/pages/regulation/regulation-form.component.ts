import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TabsModule } from 'primeng/tabs';
import { SelectModule } from 'primeng/select';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { DatePickerModule } from 'primeng/datepicker';
import { InputNumberModule } from 'primeng/inputnumber';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';
import { forkJoin } from 'rxjs';
import { AddRegulationBody, Category, UploadRegulationFields } from '../../models/regulatory.model';
import { CrawlerApiService } from '../../services/crawler-api.service';
import { apiErrorText, fmtNumber, toIsoDate } from '../../utils/display';

/** The gateway refuses larger uploads, so the file is checked here before anything is sent. */
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.doc'];

/** Trimmed text, or null so the API leaves the column empty. */
function text(value: string | null | undefined): string | null {
    const t = (value ?? '').trim();
    return t ? t : null;
}

/**
 * Add regulation: a record typed in by hand (POST /regulations/add) or a PDF/DOCX the API reads
 * and files (POST /upload-regulation, skip_analysis=true). The regulator names come from
 * GET /trigger/regulators; the folder cascade from GET /categories/roots and
 * GET /categories/children/{id}. The deepest folder chosen is sent as compliancecategory_id.
 */
@Component({
    selector: 'app-regulation-form',
    standalone: true,
    imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterModule, ButtonModule, TabsModule, SelectModule, InputTextModule, TextareaModule, DatePickerModule, InputNumberModule, TooltipModule],
    templateUrl: './regulation-form.component.html'
})
export class RegulationFormComponent implements OnInit {
    private api = inject(CrawlerApiService);
    private router = inject(Router);
    private toast = inject(MessageService);

    // ── catalogue: regulator names and the folder tree ─────────────────
    readonly regulatorOptions = signal<string[]>([]);
    readonly countries = signal<Category[]>([]);
    readonly regulatorFolders = signal<Category[]>([]);
    readonly folderCategories = signal<Category[]>([]);
    readonly loadingCatalogue = signal(false);
    readonly loadingFolders = signal(false);
    readonly catalogueError = signal<string | null>(null);

    /** The cascade is shared by both tabs: one choice of folder serves whichever form is sent. */
    readonly countryId = signal<number | null>(null);
    readonly regulatorFolderId = signal<number | null>(null);
    readonly folderCategoryId = signal<number | null>(null);
    readonly folderId = computed(() => this.folderCategoryId() ?? this.regulatorFolderId() ?? this.countryId());
    readonly folderPath = computed(() => {
        const names: string[] = [];
        const c = this.countries().find((x) => x.compliancecategory_id === this.countryId());
        const r = this.regulatorFolders().find((x) => x.compliancecategory_id === this.regulatorFolderId());
        const k = this.folderCategories().find((x) => x.compliancecategory_id === this.folderCategoryId());
        if (c) names.push(c.title);
        if (r) names.push(r.title);
        if (k) names.push(k.title);
        return names.join(' / ');
    });

    readonly statusOptions = ['active', 'inactive'];
    readonly fmtNumber = fmtNumber;

    // ── tab 1: type in ─────────────────────────────────────────────────
    readonly typeForm = new FormGroup({
        title: new FormControl('', { nonNullable: true, validators: Validators.required }),
        regulator: new FormControl('', { nonNullable: true, validators: Validators.required }),
        category: new FormControl(''),
        reference_no: new FormControl(''),
        department: new FormControl(''),
        published_date: new FormControl<Date | null>(null),
        year: new FormControl<number | null>(null),
        document_url: new FormControl(''),
        source_page_url: new FormControl(''),
        status: new FormControl('active', { nonNullable: true }),
        document_text: new FormControl(''),
        document_html: new FormControl('')
    });
    readonly saving = signal(false);
    /** Set when the API answers duplicate: the existing record's id and the API's message. */
    readonly duplicate = signal<{ id: number; message: string } | null>(null);

    // ── tab 2: upload file ─────────────────────────────────────────────
    readonly uploadForm = new FormGroup({
        regulator: new FormControl('', { nonNullable: true, validators: Validators.required }),
        document_url: new FormControl('')
    });
    readonly file = signal<File | null>(null);
    readonly fileError = signal<string | null>(null);
    readonly uploading = signal(false);
    readonly uploadError = signal<string | null>(null);
    readonly maxUploadMb = MAX_UPLOAD_BYTES / (1024 * 1024);
    readonly accept = ACCEPTED_EXTENSIONS.join(',');

    ngOnInit(): void {
        this.loadCatalogue();
    }

    // ── catalogue ──────────────────────────────────────────────────────

    loadCatalogue(): void {
        this.loadingCatalogue.set(true);
        this.catalogueError.set(null);
        forkJoin([this.api.rootCategories(), this.api.regulators()]).subscribe({
            next: ([roots, regs]) => {
                this.countries.set(roots.data);
                this.regulatorOptions.set(
                    Object.values(regs.regulators)
                        .map((r) => r.display)
                        .sort((a, b) => a.localeCompare(b))
                );
                this.loadingCatalogue.set(false);
            },
            error: (err) => {
                this.catalogueError.set(apiErrorText(err));
                this.loadingCatalogue.set(false);
            }
        });
    }

    onCountryChange(id: number | null): void {
        this.countryId.set(id);
        this.regulatorFolderId.set(null);
        this.folderCategoryId.set(null);
        this.regulatorFolders.set([]);
        this.folderCategories.set([]);
        if (id == null) return;
        this.loadingFolders.set(true);
        this.api.childCategories(id).subscribe({
            next: (r) => {
                this.regulatorFolders.set(r.data);
                this.loadingFolders.set(false);
            },
            error: () => this.loadingFolders.set(false)
        });
    }

    onRegulatorFolderChange(id: number | null): void {
        this.regulatorFolderId.set(id);
        this.folderCategoryId.set(null);
        this.folderCategories.set([]);
        if (id == null) return;
        // A regulator folder is named like the regulator; fill an empty regulator field from it.
        const folder = this.regulatorFolders().find((x) => x.compliancecategory_id === id);
        if (folder) {
            if (!this.typeForm.controls.regulator.value.trim()) this.typeForm.controls.regulator.setValue(folder.title);
            if (!this.uploadForm.controls.regulator.value.trim()) this.uploadForm.controls.regulator.setValue(folder.title);
        }
        this.loadingFolders.set(true);
        this.api.childCategories(id).subscribe({
            next: (r) => {
                this.folderCategories.set(r.data);
                this.loadingFolders.set(false);
            },
            error: () => this.loadingFolders.set(false)
        });
    }

    onFolderCategoryChange(id: number | null): void {
        this.folderCategoryId.set(id);
    }

    // ── type in ────────────────────────────────────────────────────────

    submitTyped(): void {
        if (this.saving()) return;
        this.typeForm.markAllAsTouched();
        if (this.typeForm.invalid) {
            this.toast.add({ severity: 'warn', summary: 'Not saved', detail: 'A title and a regulator are required.' });
            return;
        }
        const v = this.typeForm.getRawValue();
        const body: AddRegulationBody = {
            title: v.title.trim(),
            regulator: v.regulator.trim(),
            status: v.status,
            category: text(v.category),
            compliancecategory_id: this.folderId(),
            reference_no: text(v.reference_no),
            department: text(v.department),
            published_date: toIsoDate(v.published_date),
            year: v.year ?? null,
            document_url: text(v.document_url),
            source_page_url: text(v.source_page_url),
            document_text: text(v.document_text),
            document_html: text(v.document_html)
        };
        this.saving.set(true);
        this.duplicate.set(null);
        this.api.addRegulation(body).subscribe({
            next: (r) => {
                this.saving.set(false);
                if (r.duplicate || !r.success) {
                    this.duplicate.set({ id: r.regulation_id, message: r.message ?? 'A regulation with this title and regulator already exists.' });
                    this.toast.add({ severity: 'warn', summary: 'Already in the library', detail: `Record ${r.regulation_id} has this title and regulator.` });
                    return;
                }
                this.toast.add({ severity: 'success', summary: 'Regulation added', detail: `${body.title} stored as record ${r.regulation_id}.` });
                this.router.navigate(['/regulatory/library', r.regulation_id]);
            },
            error: (err) => {
                this.saving.set(false);
                this.toast.add({ severity: 'error', summary: 'Not saved', detail: apiErrorText(err) });
            }
        });
    }

    clearTyped(): void {
        this.typeForm.reset({ status: 'active' });
        this.duplicate.set(null);
    }

    // ── upload file ────────────────────────────────────────────────────

    onFileChosen(event: Event): void {
        const input = event.target as HTMLInputElement;
        const chosen = input.files?.[0] ?? null;
        input.value = '';
        this.fileError.set(null);
        this.uploadError.set(null);
        if (!chosen) return;
        const ext = '.' + (chosen.name.split('.').pop() ?? '').toLowerCase();
        if (!ACCEPTED_EXTENSIONS.includes(ext)) {
            this.file.set(null);
            this.fileError.set(`Only PDF and Word files (.pdf, .docx, .doc) can be read; "${chosen.name}" is not one.`);
            return;
        }
        if (chosen.size > MAX_UPLOAD_BYTES) {
            this.file.set(null);
            this.fileError.set(`"${chosen.name}" is ${this.fmtMb(chosen.size)} MB; the limit is ${this.maxUploadMb} MB.`);
            return;
        }
        this.file.set(chosen);
    }

    clearFile(): void {
        this.file.set(null);
        this.fileError.set(null);
        this.uploadError.set(null);
    }

    fmtMb(bytes: number): string {
        return (bytes / (1024 * 1024)).toFixed(bytes < 1024 * 1024 ? 2 : 1);
    }

    submitUpload(): void {
        if (this.uploading()) return;
        this.uploadForm.markAllAsTouched();
        const file = this.file();
        if (!file) {
            this.fileError.set('Choose a PDF or Word file first.');
            return;
        }
        if (this.uploadForm.invalid) {
            this.toast.add({ severity: 'warn', summary: 'Not sent', detail: 'A regulator is required.' });
            return;
        }
        const v = this.uploadForm.getRawValue();
        const fields: UploadRegulationFields = {
            regulator: v.regulator.trim(),
            compliancecategory_id: this.folderId(),
            document_url: text(v.document_url)
        };
        this.uploading.set(true);
        this.uploadError.set(null);
        this.api.uploadRegulation(file, fields).subscribe({
            next: (r) => {
                this.uploading.set(false);
                this.toast.add({ severity: 'success', summary: 'Document stored', detail: `${r.title || file.name} stored as record ${r.regulation_id}.` });
                this.router.navigate(['/regulatory/library', r.regulation_id]);
            },
            error: (err) => {
                this.uploading.set(false);
                const status = (err as { status?: number } | null)?.status;
                const message = status === 422 ? 'The API could not read enough text from this file.' : apiErrorText(err, 'The upload did not go through.');
                this.uploadError.set(message);
                this.toast.add({ severity: 'error', summary: 'Not stored', detail: message });
            }
        });
    }
}
