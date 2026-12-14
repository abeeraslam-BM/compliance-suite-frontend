import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '@/core/services/auth.service';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DatePickerModule } from 'primeng/datepicker';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { RadioButtonModule } from 'primeng/radiobutton';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TextareaModule } from 'primeng/textarea';
import { DialogModule } from 'primeng/dialog';
import { TagModule } from 'primeng/tag';
import { CurrentUserService } from '@/core/services/current-user.service';
import { RegulationCheckApiService } from '../../services/regulation-check-api.service';
import { ColumnMap, MappingRole, RegulationSummary, Regulator, RequirementsPreview, SavedMapping, ScopeDocument, LibraryItem, LibraryRoot } from '../../models/regulation-check.model';

/** The roles a requirements column can play; only the requirement text is required. */
const ROLES: { role: MappingRole; label: string; required: boolean }[] = [
    { role: 'text', label: 'Requirement', required: true },
    { role: 'external_id', label: 'ID', required: false },
    { role: 'reference', label: 'Article', required: false },
    { role: 'kind', label: 'Type', required: false },
    { role: 'quote', label: 'Quote', required: false }
];

const NO_DEPARTMENT = 'No department';

/** Screen 2: upload a regulation (text and/or files) and tick which policies to check it against. */
@Component({
    selector: 'app-pc-new-regulation-check',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, CheckboxModule, DatePickerModule, DialogModule, InputTextModule, RadioButtonModule, SelectModule, SelectButtonModule, TagModule, TextareaModule],
    templateUrl: './new-check.component.html'
})
export class NewRegulationCheckComponent implements OnInit {
    private api = inject(RegulationCheckApiService);
    readonly canEditMapping = inject(AuthService).hasPermission(PERMISSIONS.uc108MappingEdit);
    private router = inject(Router);
    private route = inject(ActivatedRoute);
    private currentUser = inject(CurrentUserService);

    regulators: Regulator[] = [];
    /** D61: a new regulation, or a new version of one checked before (picked here, never guessed). */
    readonly modes = [
        { label: 'From the regulatory library', value: 'uc2' },
        { label: 'New regulation', value: 'new' },
        { label: 'New version of an existing regulation', value: 'version' }
    ];
    mode: 'uc2' | 'new' | 'version' = 'new';
    /** D127: browsing the regulatory library: country > regulator > folders > regulations. */
    libRoots: LibraryRoot[] = [];
    libPath: { id: string; title: string }[] = [];
    libItems: { type: 'folder' | 'regulation'; id: string | number; title: string; note?: string; key?: string | null; obligations?: number; ready?: boolean; has_text?: boolean; summary?: string | null }[] = [];
    libPicked: { id: number; title: string; key: string | null; obligations?: number } | null = null;
    libSearch = '';
    libLoading = false;
    libError: string | null = null;

    regulations: RegulationSummary[] = [];
    versionOf: string | null = null;
    /** Requirements the user already has (optional): a file and/or rows typed in. */
    requirementsFile: File | null = null;
    requirementRows: { text: string; reference: string }[] = [];
    /** With own requirements: check only those, or also find requirements in the articles they don't cover. */
    fillUncovered = true;

    get hasOwnRequirements(): boolean {
        return !!this.requirementsFile || this.requirementRows.some((r) => r.text.trim());
    }
    documents: ScopeDocument[] = [];
    groups: { department: string; documents: ScopeDocument[] }[] = [];

    title = '';
    regulator: string | null = null;
    description = '';
    files: File[] = [];
    effectiveDate: Date | null = null;
    issuedOn: Date | null = null;
    chosen = new Set<number>();
    docSearch = '';

    dragging = false;
    saving = false;
    error: string | null = null;

    ngOnInit(): void {
        this.currentUser.load().subscribe();
        this.api.regulators().subscribe((r) => (this.regulators = r));
        this.api.regulations().subscribe((r) => (this.regulations = r));
        const asked = this.route.snapshot.queryParamMap; // D127: from the "New in the regulatory library" list
        if (asked.get('uc2')) {
            this.setMode('uc2');
            this.libPicked = { id: Number(asked.get('uc2')), title: asked.get('title') || 'Regulation from the library', key: null };
        }
        this.api.documents().subscribe((d) => {
            this.documents = d.filter((x) => x.status === 'published').sort((a, b) => a.title.localeCompare(b.title));
            const docs = (asked.get('docs') || '')
                .split(',')
                .map(Number)
                .filter((n) => this.documents.some((x) => x.document_id === n));
            if (docs.length) this.chosen = new Set(docs);
            // one group per department whatever its capitals or spaces ('Compliance department' = 'Compliance Department')
            const key = (x: ScopeDocument) => (x.department || NO_DEPARTMENT).trim().replace(/\s+/g, ' ').toLowerCase();
            const shown = new Map<string, string>();
            for (const x of this.documents) if (!shown.has(key(x))) shown.set(key(x), (x.department || NO_DEPARTMENT).trim().replace(/\s+/g, ' '));
            const keys = [...shown.keys()].sort((a, b) => (shown.get(a) === NO_DEPARTMENT ? 1 : shown.get(b) === NO_DEPARTMENT ? -1 : shown.get(a)!.localeCompare(shown.get(b)!)));
            this.groups = keys.map((k) => ({ department: shown.get(k)!, documents: this.documents.filter((x) => key(x) === k) }));
        });
    }

    /** Title, regulator and scope from the version picked; all can still be changed. */
    pickVersion(checkId: string | null): void {
        this.versionOf = checkId;
        const r = this.regulations.find((x) => x.check_id === checkId);
        if (!r) return;
        this.title = r.title;
        this.regulator = r.regulator;
        this.chosen = new Set(r.scope.documents?.length ? r.scope.documents : this.documents.map((d) => d.document_id));
    }

    setMode(mode: 'uc2' | 'new' | 'version'): void {
        this.mode = mode;
        if (mode !== 'version') this.versionOf = null;
        if (mode === 'uc2' && !this.libItems.length) this.openRoot();
    }

    /** Countries first; a country lists its regulators; a regulator or folder lists what the library keeps in it. */
    openRoot(): void {
        this.libPath = [];
        this.libSearch = '';
        const show = () =>
            (this.libItems = this.libRoots
                .filter((r) => r.kind === 'country')
                .map((c) => ({
                    type: 'folder' as const,
                    id: c.id,
                    title: c.title,
                    note: this.countryNote(c.id)
                })));
        if (this.libRoots.length) {
            show();
            return;
        }
        this.libLoading = true;
        this.libError = null;
        this.api
            .libraryRoots()
            .pipe(finalize(() => (this.libLoading = false)))
            .subscribe({
                next: (r) => ((this.libRoots = r), show()),
                error: (e) => (this.libError = e?.error?.detail ?? 'The regulatory library could not be read.')
            });
    }

    private countryNote(id: string): string {
        const regs = this.libRoots.filter((r) => r.parent_id === id);
        const n = regs.reduce((t, r) => t + (r.regulations ?? 0), 0);
        return `${regs.length} regulator${regs.length === 1 ? '' : 's'} · ${n.toLocaleString()} regulations`;
    }

    openFolder(f: { id: string | number; title: string }): void {
        this.libPath = [...this.libPath, { id: String(f.id), title: f.title }];
        this.loadFolder();
    }

    openCrumb(c: { id: string; title: string }): void {
        this.libPath = this.libPath.slice(0, this.libPath.findIndex((x) => x.id === c.id) + 1);
        this.loadFolder();
    }

    private loadFolder(): void {
        const here = this.libPath[this.libPath.length - 1];
        this.libSearch = '';
        const regulators = this.libRoots.filter((r) => r.parent_id === here.id);
        if (regulators.length) {
            // a country: its regulators, as the library shows them
            this.libItems = regulators.map((r) => ({ type: 'folder', id: r.id, title: r.title, note: `${(r.regulations ?? 0).toLocaleString()} regulations` }));
            return;
        }
        this.libLoading = true;
        this.libError = null;
        this.api
            .libraryFolder(here.id)
            .pipe(finalize(() => (this.libLoading = false)))
            .subscribe({
                next: (items: LibraryItem[]) => (this.libItems = items.map((i) => ({ ...i, note: i.regulations ? `${i.regulations.toLocaleString()} regulations` : undefined }))),
                error: (e) => (this.libError = e?.error?.detail ?? 'The regulatory library could not be read.')
            });
    }

    private matches(t: string): boolean {
        const q = this.libSearch.trim().toLowerCase();
        return !q || t.toLowerCase().includes(q);
    }

    get shownLibFolders() {
        return this.libItems.filter((i) => i.type === 'folder' && this.matches(i.title));
    }

    get shownLibRegulations() {
        return this.libItems.filter((i) => i.type === 'regulation' && this.matches(i.title)).sort((a, b) => Number(!!b.ready) - Number(!!a.ready));
    }

    pickRegulation(r: { id: string | number; title: string; key?: string | null; obligations?: number; ready?: boolean }): void {
        if (r.ready) this.libPicked = { id: Number(r.id), title: r.title, key: r.key ?? null, obligations: r.obligations };
    }

    onDrop(event: DragEvent): void {
        event.preventDefault();
        this.dragging = false;
        this.add(Array.from(event.dataTransfer?.files ?? []));
    }

    onPick(input: HTMLInputElement): void {
        this.add(Array.from(input.files ?? []));
        input.value = '';
    }

    private add(files: File[]): void {
        const ok = files.filter((f) => /\.(pdf|docx|doc)$/i.test(f.name));
        this.error = ok.length < files.length ? 'Only PDF and Word (.docx) files can be added.' : null;
        for (const f of ok) {
            if (!this.files.some((x) => x.name === f.name && x.size === f.size)) this.files.push(f);
        }
        // title from the first file's name until the user types one
        if (!this.title && this.files.length)
            this.title = this.files[0].name
                .replace(/\.(pdf|docx|doc)$/i, '')
                .replace(/[_-]+/g, ' ')
                .trim();
    }

    onRequirementsFile(input: HTMLInputElement): void {
        const f = input.files?.[0] ?? null;
        input.value = '';
        if (f && !/\.(xlsx|csv)$/i.test(f.name)) {
            this.error = 'Requirements can be read from Excel (.xlsx) or CSV files.';
            return;
        }
        this.requirementsFile = f;
        this.preview = null;
        if (f) this.loadPreview();
    }

    // ── column mapping: guess + preview; the confirmed mapping is saved and used next time ──

    readonly roles = ROLES;
    preview: RequirementsPreview | null = null;
    mapping: ColumnMap = {};
    header = true;
    previewLoading = false;
    /** Read with a saved mapping or the template, or confirmed by the user: no question left. */
    mappingConfirmed = false;
    /** The saved mapping is used as it was (nothing to save again). */
    usingSaved = false;

    loadPreview(header?: boolean): void {
        if (!this.requirementsFile) return;
        this.previewLoading = true;
        this.error = null;
        this.api
            .previewRequirements(this.requirementsFile, header)
            .pipe(finalize(() => (this.previewLoading = false)))
            .subscribe({
                next: (p) => {
                    this.preview = p;
                    this.header = p.header;
                    this.mapping = { ...p.mapping };
                    this.usingSaved = !!p.saved;
                    this.mappingConfirmed = !!p.saved || p.template;
                },
                error: (e) => {
                    this.preview = null;
                    this.requirementsFile = null;
                    this.error = e?.error?.detail ?? 'The requirements file could not be read.';
                }
            });
    }

    get columnOptions(): { label: string; value: string | null }[] {
        return [{ label: '— none —', value: null }, ...(this.preview?.columns ?? []).map((c) => ({ label: c, value: c }))];
    }

    setRole(role: MappingRole, column: string | null): void {
        this.mapping = { ...this.mapping, [role]: column };
        this.mappingConfirmed = false;
        this.usingSaved = false;
    }

    /** The first rows as they will be read: one cell per role. */
    get previewRows(): Record<string, string>[] {
        const cols = this.preview?.columns ?? [];
        return (this.preview?.sample ?? []).map((row) => {
            const out: Record<string, string> = {};
            for (const r of ROLES) {
                const name = this.mapping[r.role];
                const i = name ? cols.indexOf(name) : -1;
                out[r.role] = i >= 0 ? (row[i] ?? '') : '';
            }
            return out;
        });
    }

    get shownRoles() {
        return ROLES.filter((r) => r.required || this.mapping[r.role]);
    }

    confirmMapping(): void {
        if (this.mapping.text) this.mappingConfirmed = true;
    }

    // saved mappings: list, edit, delete
    showMappings = false;
    savedMappings: SavedMapping[] = [];
    editing: Record<number, ColumnMap> = {};

    openMappings(): void {
        this.showMappings = true;
        this.api.mappings().subscribe((m) => {
            this.savedMappings = m;
            this.editing = Object.fromEntries(m.map((x) => [x.mapping_id, { ...x.mapping }]));
        });
    }

    mappingOptions(m: SavedMapping): { label: string; value: string | null }[] {
        return [{ label: '— none —', value: null }, ...m.headings.columns.map((c) => ({ label: c, value: c }))];
    }

    saveEdit(m: SavedMapping): void {
        this.api.editMapping(m.mapping_id, this.editing[m.mapping_id], this.currentUser.profile()?.name ?? null).subscribe({
            next: (saved) => {
                this.savedMappings = this.savedMappings.map((x) => (x.mapping_id === saved.mapping_id ? saved : x));
                if (this.requirementsFile) this.loadPreview();
            },
            error: (e) => (this.error = e?.error?.detail ?? 'The mapping could not be saved.')
        });
    }

    deleteSaved(m: SavedMapping): void {
        if (!confirm(`Delete the saved mapping for "${m.headings.columns.join(', ')}"?`)) return;
        this.api.deleteMapping(m.mapping_id).subscribe(() => {
            this.savedMappings = this.savedMappings.filter((x) => x.mapping_id !== m.mapping_id);
            if (this.requirementsFile) this.loadPreview();
        });
    }

    get templateUrl(): string {
        return this.api.templateUrl;
    }

    clearRequirementsFile(): void {
        this.requirementsFile = null;
        this.preview = null;
        this.mappingConfirmed = false;
    }

    addRow(): void {
        this.requirementRows.push({ text: '', reference: '' });
    }

    removeRow(i: number): void {
        this.requirementRows.splice(i, 1);
    }

    remove(file: File): void {
        this.files = this.files.filter((f) => f !== file);
    }

    // ── scope tree: a department ticks all its documents; documents can be picked one by one ──

    /** Groups with only the documents matching the search (a department name match keeps all of them). */
    get shownGroups() {
        const words = this.docSearch.trim().toLowerCase();
        if (!words) return this.groups;
        return this.groups.map((g) => ({ department: g.department, documents: g.department.toLowerCase().includes(words) ? g.documents : g.documents.filter((d) => d.title.toLowerCase().includes(words)) })).filter((g) => g.documents.length);
    }

    state(docs: ScopeDocument[]): 'all' | 'some' | 'none' {
        const n = docs.filter((d) => this.chosen.has(d.document_id)).length;
        return n === 0 ? 'none' : n === docs.length ? 'all' : 'some';
    }

    toggleGroup(docs: ScopeDocument[]): void {
        const all = this.state(docs) === 'all';
        for (const d of docs) all ? this.chosen.delete(d.document_id) : this.chosen.add(d.document_id);
    }

    toggleDoc(d: ScopeDocument): void {
        this.chosen.has(d.document_id) ? this.chosen.delete(d.document_id) : this.chosen.add(d.document_id);
    }

    /** What will be checked, in words: 'All policies and procedures', 'IT, Risk, 2 documents'. */
    get scopeLabel(): string {
        if (!this.chosen.size) return 'Nothing chosen yet';
        if (this.state(this.documents) === 'all') return 'All policies and procedures';
        const parts: string[] = [];
        let loose = 0;
        for (const g of this.groups) {
            const s = this.state(g.documents);
            if (s === 'all') parts.push(g.department);
            else if (s === 'some') loose += g.documents.filter((d) => this.chosen.has(d.document_id)).length;
        }
        if (loose) parts.push(`${loose} document${loose === 1 ? '' : 's'}`);
        return parts.join(', ');
    }

    get canStart(): boolean {
        if (this.mode === 'uc2') return !!this.libPicked && this.chosen.size > 0 && !this.saving;
        return (
            !!this.title.trim() &&
            !!this.regulator &&
            (!!this.description.trim() || this.files.length > 0) &&
            this.chosen.size > 0 &&
            (this.mode === 'new' || !!this.versionOf) &&
            !this.saving &&
            (!this.requirementsFile || (!!this.preview && this.mappingConfirmed))
        );
    }

    private day(d: Date | null): string | null {
        if (!d) return null;
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    start(): void {
        if (!this.canStart) return;
        this.saving = true;
        this.error = null;
        if (this.mode === 'uc2') {
            this.api
                .libraryCheck(this.libPicked!.id, {
                    documents: this.state(this.documents) === 'all' ? null : [...this.chosen],
                    submitted_by: this.currentUser.profile()?.name ?? null
                })
                .pipe(finalize(() => (this.saving = false)))
                .subscribe({
                    next: (r) => this.router.navigate(['/policy/regulation-checks', r.check_id]),
                    error: (e) => (this.error = e?.error?.detail ?? 'The check could not be started.')
                });
            return;
        }
        this.api
            .upload({
                title: this.title.trim(),
                regulator: this.regulator!,
                description: this.description.trim() || null,
                effective_date: this.day(this.effectiveDate),
                issued_on: this.day(this.issuedOn),
                departments: null,
                // everything ticked = no limit; otherwise the exact documents ticked
                documents: this.state(this.documents) === 'all' ? null : [...this.chosen],
                submitted_by: this.currentUser.profile()?.name ?? null,
                version_of: this.mode === 'version' ? this.versionOf : null,
                requirements_file: this.requirementsFile,
                // the mapping shown and confirmed; saved unless it is the saved one or the template
                requirements_mapping: this.requirementsFile && this.preview ? { header: this.header, mapping: this.mapping, save: !this.usingSaved && !this.preview.template } : null,
                requirement_rows: this.requirementRows,
                fill_uncovered: this.fillUncovered,
                files: this.files
            })
            .pipe(finalize(() => (this.saving = false)))
            .subscribe({
                next: (r) => this.router.navigate(['/policy/regulation-checks', r.check_id]),
                error: (e) => (this.error = e?.error?.detail ?? 'The check could not be started.')
            });
    }

    cancel(): void {
        this.router.navigate(['/policy/regulation-checks']);
    }
}
