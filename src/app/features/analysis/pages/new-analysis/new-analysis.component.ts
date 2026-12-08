import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TabsModule } from 'primeng/tabs';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { SelectButtonModule } from 'primeng/selectbutton';
import { InputTextModule } from 'primeng/inputtext';
import { CheckboxModule } from 'primeng/checkbox';
import { AutoCompleteModule } from 'primeng/autocomplete';
import { MessageModule } from 'primeng/message';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';
import { CrawlerApiService } from '@/features/regulatory-library/services/crawler-api.service';
import { Regulation, RegulationVersion } from '@/features/regulatory-library/models/regulatory.model';
import { AnalysisDocument, AnalysisKind, AnalysisRequest, ModelOption, ModelOptions, UploadFields } from '../../models/analysis.model';
import { Uc15ApiService } from '../../services/uc15-api.service';
import { uc15ErrorText } from '../../utils/uc15-errors';
import { fmtDateTime } from '../../utils/analysis-display';
import { START_LIMITS, UPLOAD_ACCEPT, fmtBytes, isUploadable, jsonBytes, textFromHtml } from '../../utils/start-limits';

type Source = 'library' | 'upload';

/** One library version as sent to UC-15: its text (from the HTML when the text is empty) and HTML. */
interface PreparedVersion {
    version: RegulationVersion | null;
    text: string;
    html: string | null;
}

/**
 * New Analysis: start a UC-15 analysis from a regulation in the library (UC-2) or from PDF or Word
 * files. From the library the screen sends the current version's text and HTML with the
 * regulation and version IDs, and the version before it as `previous_documents`, so UC-15 compares
 * the two. Every option UC-15 takes is shown except `client_document`: UC-15 only reads published
 * regulation text, so that safeguard stays in the API but not on the screen (decided 7 Dec). The request is measured against the gateway's and
 * UC-15's limits before it is sent. `?regulation=<id>` opens the library tab with that record.
 */
@Component({
    selector: 'app-new-analysis',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, TabsModule, SelectModule, SelectButtonModule, InputTextModule, CheckboxModule, AutoCompleteModule, MessageModule, TooltipModule, TagModule],
    templateUrl: './new-analysis.component.html'
})
export class NewAnalysisComponent implements OnInit {
    private uc15 = inject(Uc15ApiService);
    private library = inject(CrawlerApiService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private toast = inject(MessageService);

    readonly limits = START_LIMITS;
    readonly accept = UPLOAD_ACCEPT;
    readonly fmtBytes = fmtBytes;
    readonly fmtDateTime = fmtDateTime;

    source: Source = 'library';

    // ── library: a regulator first, then that regulator's regulations a page at a time ──
    // (the library holds tens of thousands of records, and UC-2 has no title search; UC-2's
    // regulator filter is given the display name, which matches how the records are stored)
    readonly libraryRegulators = signal<{ label: string; value: string }[]>([]);
    libraryRegulator: string | null = null;
    readonly regulations = signal<Regulation[]>([]);
    readonly regulationTotal = signal(0);
    readonly loadingRegulations = signal(false);
    readonly libraryError = signal<string | null>(null);
    regulationId: number | null = null;
    readonly regulation = signal<Regulation | null>(null);
    readonly current = signal<PreparedVersion | null>(null);
    readonly previous = signal<PreparedVersion | null>(null);
    readonly loadingVersions = signal(false);

    // ── upload ──────────────────────────────────────────────────────────
    readonly files = signal<File[]>([]);
    readonly previousFiles = signal<File[]>([]);
    readonly fileProblems = signal<string[]>([]);
    dragOver: 'files' | 'previous' | null = null;

    // ── options ─────────────────────────────────────────────────────────
    title = '';
    regulator = '';
    reference = '';
    publicationDate = '';
    layers: AnalysisKind = 'full';
    reanalyse = false;
    selection = false;
    requirementTypes: string[] = [];
    readonly layerOptions = [
        { label: 'Requirements and activities', value: 'full' },
        { label: 'Requirements only', value: 'requirements' }
    ];

    // ── models (B3): the approved shortlist from GET /v1/options; hidden when UC-15 offers none ──
    readonly modelOptions = signal<ModelOptions | null>(null);
    extractor: string | null = null;
    reviewer: string | null = null;
    readonly tierLabel: Partial<Record<string, string>> = { standard: 'Standard', assisted: 'Assisted', alternative: 'Alternative' };
    /** Reviewers from another family than the chosen extractor (UC-15 refuses a same-family pair). */
    readonly reviewerOptions = computed(() => {
        this.tick();
        const opts = this.modelOptions();
        const family = opts?.extractors.find((o) => o.model === this.extractor)?.family;
        return (opts?.reviewers ?? []).filter((o) => o.family !== family);
    });

    readonly submitting = signal(false);
    readonly submitError = signal<string | null>(null);
    /** Kept until a start succeeds, so a retry after a dropped answer can't start the analysis twice. */
    private idempotencyKey = crypto.randomUUID();
    private readonly tick = signal(0);

    readonly regulationOptions = computed(() =>
        this.regulations().map((r) => ({ label: `${r.title}${r.reference_no ? ' · ' + r.reference_no : ''}`, value: r.id, regulator: r.regulator, search: `${r.title} ${r.reference_no ?? ''} ${r.regulator}` }))
    );

    /** What the screen would send from the library, or null when nothing is ready. */
    readonly libraryRequest = computed<AnalysisRequest | null>(() => {
        this.tick();
        const reg = this.regulation();
        const cur = this.current();
        if (!reg || !cur || !cur.text.trim()) return null;
        const doc = (p: PreparedVersion): AnalysisDocument => ({ source_document: reg.title.slice(0, 200) || `regulation-${reg.id}`, text: p.text, html: p.html });
        const prev = this.previous();
        return {
            documents: [doc(cur)],
            previous_documents: prev && prev.text.trim() ? [doc(prev)] : null,
            regulation_id: reg.id,
            version_id: cur.version?.version_id ?? null,
            ...this.fields()
        };
    });

    /** Why the request can't be sent as it stands; empty when it can. */
    readonly problems = computed<string[]>(() => {
        this.tick();
        const out: string[] = [];
        if (this.source === 'library') {
            const body = this.libraryRequest();
            if (!body) return out;
            const chars = [...body.documents, ...(body.previous_documents ?? [])].reduce((n, d) => n + (d.text?.length ?? 0) + (d.html?.length ?? 0), 0);
            const bytes = jsonBytes(body);
            if (bytes > START_LIMITS.jsonBytes) out.push(`The request is ${fmtBytes(bytes)}; the limit for an analysis from the library is ${fmtBytes(START_LIMITS.jsonBytes)}.`);
            if (chars > START_LIMITS.textChars) out.push(`The text and HTML come to ${chars.toLocaleString('en-GB')} characters; UC-15 takes at most ${START_LIMITS.textChars.toLocaleString('en-GB')} in one analysis.`);
        } else {
            const all = [...this.files(), ...this.previousFiles()];
            const total = all.reduce((n, f) => n + f.size, 0);
            if (all.length > START_LIMITS.documents) out.push(`${all.length} files; at most ${START_LIMITS.documents} in one analysis.`);
            if (total > START_LIMITS.uploadBytes) out.push(`The files come to ${fmtBytes(total)}; the limit is ${fmtBytes(START_LIMITS.uploadBytes)} in one analysis.`);
            out.push(...this.fileProblems());
        }
        return out;
    });

    readonly canSubmit = computed(() => {
        this.tick();
        if (this.submitting() || this.problems().length) return false;
        return this.source === 'library' ? !!this.libraryRequest() : this.files().length > 0;
    });

    ngOnInit(): void {
        this.uc15.modelOptions({ quiet: true }).subscribe({
            next: (o) => {
                if (!o.extractors.length || !o.reviewers.length) return;
                this.modelOptions.set(o);
                this.extractor = o.extractors.find((x) => x.default)?.model ?? o.extractors[0].model;
                this.pickExtractor();
            },
            error: () => undefined // no picker: UC-15's configured models run
        });
        this.library.regulators().subscribe({
            next: (res) => {
                const names = [...new Set(Object.values(res.regulators ?? {}).map((e) => e.display))];
                this.libraryRegulators.set(names.sort((a, b) => a.localeCompare(b)).map((n) => ({ label: n, value: n })));
                if (this.libraryRegulator && !names.includes(this.libraryRegulator)) this.addRegulatorOption(this.libraryRegulator);
            },
            error: (err) => this.libraryError.set(err?.error?.detail ?? 'The regulatory library did not answer. Upload a file instead, or try again later.')
        });
        // from a record's "Analyse" button: that one record, by id
        const wanted = Number(this.route.snapshot.queryParamMap.get('regulation'));
        if (wanted) {
            this.loadingRegulations.set(true);
            this.library.regulation(wanted).subscribe({
                next: (r) => {
                    const reg = { ...r, compliancecategory_id: r.category_info?.id ?? null } as Regulation;
                    this.loadingRegulations.set(false);
                    this.libraryRegulator = reg.regulator;
                    this.addRegulatorOption(reg.regulator);
                    this.regulations.set([reg]);
                    this.regulationTotal.set(1);
                    this.regulationId = reg.id;
                    this.pickRegulation(reg.id);
                },
                error: (err) => {
                    this.loadingRegulations.set(false);
                    this.libraryError.set(err?.error?.detail ?? 'The regulation could not be read from the library.');
                }
            });
        }
    }

    changed(): void {
        this.tick.update((n) => n + 1);
    }

    /** A new extractor keeps the reviewer when it is another family, else takes the default (or first) that is. */
    pickExtractor(): void {
        this.changed();
        const allowed = this.reviewerOptions();
        if (!allowed.some((o) => o.model === this.reviewer)) this.reviewer = (allowed.find((o) => o.default) ?? allowed[0])?.model ?? null;
        this.changed();
    }

    optionHint(o: ModelOption | undefined): string {
        if (!o) return '';
        if (o.tier === 'assisted') return 'Finds about 85% of what the standard model finds, so the review matters more.';
        if (o.label_flags === false) return 'Adds missed requirements and flags rows that are not requirements; does not flag labels.';
        return o.default ? 'The default.' : '';
    }

    extractorOption(): ModelOption | undefined {
        return this.modelOptions()?.extractors.find((o) => o.model === this.extractor);
    }

    reviewerOption(): ModelOption | undefined {
        return this.modelOptions()?.reviewers.find((o) => o.model === this.reviewer);
    }

    setSource(value: unknown): void {
        this.source = value === 'upload' ? 'upload' : 'library';
        this.submitError.set(null);
        if (this.source === 'upload') this.clearLibraryDetails();
        else this.fillLibraryDetails(false);
        this.changed();
    }

    /** The record's title, regulator, reference and date; `overwrite` false fills only empty fields. */
    private fillLibraryDetails(overwrite: boolean): void {
        const reg = this.regulation();
        if (!reg) return;
        if (overwrite || !this.title) this.title = reg.title ?? '';
        if (overwrite || !this.regulator) this.regulator = reg.regulator ?? '';
        if (overwrite || !this.reference) this.reference = reg.reference_no ?? '';
        if (overwrite || !this.publicationDate) this.publicationDate = reg.published_date ?? '';
    }

    /** Details the library filled in and nobody changed don't belong to an uploaded file. */
    private clearLibraryDetails(): void {
        const reg = this.regulation();
        if (!reg) return;
        if (this.title === (reg.title ?? '')) this.title = '';
        if (this.regulator === (reg.regulator ?? '')) this.regulator = '';
        if (this.reference === (reg.reference_no ?? '')) this.reference = '';
        if (this.publicationDate === (reg.published_date ?? '')) this.publicationDate = '';
    }

    // ── library ─────────────────────────────────────────────────────────

    static readonly PAGE = 50;

    /** A regulator chosen: its first page of regulations, newest first (UC-2's order). */
    pickLibraryRegulator(): void {
        this.regulationId = null;
        this.pickRegulation(null);
        this.regulations.set([]);
        this.regulationTotal.set(0);
        if (this.libraryRegulator) this.loadRegulations(0);
    }

    /** The next page of the chosen regulator's regulations, added to the list. */
    loadMoreRegulations(): void {
        this.loadRegulations(this.regulations().length);
    }

    private loadRegulations(offset: number): void {
        const regulator = this.libraryRegulator;
        if (!regulator) return;
        this.loadingRegulations.set(true);
        this.libraryError.set(null);
        this.library.regulations({ regulators: [regulator], limit: NewAnalysisComponent.PAGE, offset }).subscribe({
            next: (res) => {
                if (regulator !== this.libraryRegulator) return; // a later choice won
                const page = Object.values(res.data ?? {}).flatMap((g) => g.regulations);
                const seen = new Set(this.regulations().map((r) => r.id));
                this.regulations.set([...(offset ? this.regulations() : []), ...page.filter((r) => !offset || !seen.has(r.id))]);
                this.regulationTotal.set(res.pagination?.total ?? page.length);
                this.loadingRegulations.set(false);
            },
            error: (err) => {
                this.loadingRegulations.set(false);
                this.libraryError.set(err?.error?.detail ?? 'The regulatory library did not answer. Upload a file instead, or try again later.');
            }
        });
    }

    private addRegulatorOption(name: string): void {
        if (!name || this.libraryRegulators().some((o) => o.value === name)) return;
        this.libraryRegulators.update((list) => [...list, { label: name, value: name }].sort((a, b) => a.label.localeCompare(b.label)));
    }

    /**
     * GET /regulation/{id}/versions with their content: the version marked active (else the newest)
     * is analysed, and the one stored before it is sent as the earlier version. A record with no
     * stored versions is read from GET /regulation/{id} (its HTML).
     */
    pickRegulation(id: number | null): void {
        this.regulation.set(null);
        this.current.set(null);
        this.previous.set(null);
        this.submitError.set(null);
        this.changed();
        if (id == null) return;
        const reg = this.regulations().find((r) => r.id === id) ?? null;
        this.regulation.set(reg);
        this.fillLibraryDetails(true);
        this.loadingVersions.set(true);
        this.library.versions(id, true).subscribe({
            next: (res) => {
                const versions = res.versions ?? [];
                if (!versions.length) return this.fromRecord(id);
                const at = Math.max(
                    0,
                    versions.findIndex((v) => v.status === 'active')
                );
                this.current.set(this.prepare(versions[at]));
                this.previous.set(versions[at + 1] ? this.prepare(versions[at + 1]) : null);
                this.loadingVersions.set(false);
                this.changed();
            },
            error: () => this.fromRecord(id)
        });
    }

    private fromRecord(id: number): void {
        this.library.regulation(id).subscribe({
            next: (r) => {
                const html = r.document_html ?? null;
                this.current.set({ version: null, text: html ? textFromHtml(html) : '', html });
                this.loadingVersions.set(false);
                this.changed();
            },
            error: (err) => {
                this.loadingVersions.set(false);
                this.libraryError.set(err?.error?.detail ?? 'The regulation could not be read from the library.');
            }
        });
    }

    private prepare(v: RegulationVersion): PreparedVersion {
        const html = v.content_html || null;
        const text = v.content_text?.trim() ? v.content_text : html ? textFromHtml(html) : '';
        return { version: v, text, html };
    }

    // ── upload ──────────────────────────────────────────────────────────

    onPick(event: Event, which: 'files' | 'previous'): void {
        const input = event.target as HTMLInputElement;
        this.addFiles(Array.from(input.files ?? []), which);
        input.value = '';
    }

    onDragOver(event: DragEvent, which: 'files' | 'previous' | null): void {
        event.preventDefault();
        this.dragOver = which;
    }

    onDrop(event: DragEvent, which: 'files' | 'previous'): void {
        event.preventDefault();
        this.dragOver = null;
        this.addFiles(Array.from(event.dataTransfer?.files ?? []), which);
    }

    removeFile(file: File, which: 'files' | 'previous'): void {
        const list = which === 'files' ? this.files : this.previousFiles;
        list.update((fs) => fs.filter((f) => f !== file));
        this.changed();
    }

    /** Keeps PDF and Word files within the per-file limit; says why any other was left out. */
    private addFiles(picked: File[], which: 'files' | 'previous'): void {
        const problems: string[] = [];
        const ok = picked.filter((f) => {
            if (!isUploadable(f)) problems.push(`${f.name}: only PDF and Word (.docx) files.`);
            else if (f.size > START_LIMITS.fileBytes) problems.push(`${f.name} is ${fmtBytes(f.size)}; one file can be at most ${fmtBytes(START_LIMITS.fileBytes)}.`);
            else return true;
            return false;
        });
        this.fileProblems.set(problems);
        const list = which === 'files' ? this.files : this.previousFiles;
        list.update((fs) => [...fs, ...ok.filter((f) => !fs.some((x) => x.name === f.name && x.size === f.size))]);
        if (which === 'files' && !this.title && ok.length) this.title = ok[0].name.replace(/\.(pdf|docx)$/i, '');
        this.changed();
    }

    // ── start ───────────────────────────────────────────────────────────

    submit(): void {
        if (!this.canSubmit()) return;
        this.submitting.set(true);
        this.submitError.set(null);
        const quiet = { quiet: true };
        const call = this.source === 'library' ? this.uc15.start(this.libraryRequest()!, this.idempotencyKey, quiet) : this.uc15.upload(this.files(), this.fields(), this.previousFiles(), this.idempotencyKey, quiet);
        call.subscribe({
            next: (job) => {
                this.submitting.set(false);
                this.idempotencyKey = crypto.randomUUID();
                this.toast.add({ severity: 'success', summary: job.repeated ? 'Already started' : 'Analysis started', detail: job.title || 'It appears in the Analysis Queue.' });
                this.router.navigate(['/analysis/queue']);
            },
            error: (err) => {
                this.submitting.set(false);
                this.submitError.set(uc15ErrorText(err));
            }
        });
    }

    /** The options, without empty strings (UC-15's defaults apply); models only as shortlist picks (B3), never a free name. */
    private fields(): UploadFields {
        const out: UploadFields = { layers: this.layers, reanalyse: this.reanalyse, selection: this.selection };
        if (this.title.trim()) out.document_title = this.title.trim().slice(0, 500);
        if (this.regulator.trim()) out.regulator = this.regulator.trim().slice(0, 300);
        if (this.reference.trim()) out.reference = this.reference.trim().slice(0, 300);
        if (this.publicationDate.trim()) out.publication_date = this.publicationDate.trim().slice(0, 50);
        const types = this.requirementTypes.map((t) => t.trim()).filter(Boolean);
        if (types.length) out.requirement_types = types;
        // a pick that isn't the default pair is sent; the defaults are left out, so UC-15's configured models run
        const opts = this.modelOptions();
        if (opts && this.extractor && this.reviewer) {
            const isDefault = (list: ModelOption[], name: string) => list.find((o) => o.model === name)?.default === true;
            if (!isDefault(opts.extractors, this.extractor) || !isDefault(opts.reviewers, this.reviewer)) {
                out.extractor = this.extractor;
                out.reviewer = this.reviewer;
            }
        }
        return out;
    }
}
