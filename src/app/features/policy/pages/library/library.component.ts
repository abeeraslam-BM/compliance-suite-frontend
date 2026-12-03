import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, finalize, of } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ComplianceApiService, flatten, withoutDropped } from '../../services/compliance-api.service';
import { Clause, DocOverview, DocStatus, LibraryDoc } from '../../models/library.model';
import { BASE, reviewIn, statusLabel, statusTone, visibilityLabel } from '../../utils/display';
import { NextStep, STAGES, StageKey, nextStep, stageLabel, stageOf, stageTone } from '../../utils/stage';
import { RegulationCheckApiService } from '../../regulation-checks/services/regulation-check-api.service';
import { RegulationCheck } from '../../regulation-checks/models/regulation-check.model';

type StatusFilter = 'current' | DocStatus | 'all';

/** Every document, by department or as a table. A document opens down to its sections and clauses in place. */
@Component({
    selector: 'app-pc-library',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, IconFieldModule, InputIconModule, InputTextModule, SelectModule, SelectButtonModule, TableModule, TagModule],
    templateUrl: './library.component.html'
})
export class LibraryComponent implements OnInit {
    private api = inject(ComplianceApiService);
    private regulationApi = inject(RegulationCheckApiService);
    private router = inject(Router);
    private route = inject(ActivatedRoute);

    readonly stageLabel = stageLabel;
    readonly stageTone = stageTone;
    readonly stageChips: { key: StageKey | null; label: string }[] = [{ key: null, label: 'All' }, ...STAGES.map((s) => ({ key: s.key as StageKey, label: s.key === 'publish' ? 'Never checked' : s.label })), { key: 'done', label: 'Up to date' }];

    readonly statusLabel = statusLabel;
    readonly statusTone = statusTone;
    readonly visibilityLabel = visibilityLabel;
    readonly modeOptions = [
        { label: 'Structure', value: 'structure' },
        { label: 'Table', value: 'table' }
    ];
    readonly statusOptions: { value: StatusFilter; label: string }[] = [
        { value: 'current', label: 'Current' },
        { value: 'published', label: 'Published' },
        { value: 'draft', label: 'In review' },
        { value: 'superseded', label: 'Superseded' },
        { value: 'all', label: 'All' }
    ];

    documents: LibraryDoc[] = [];
    overview = new Map<number, DocOverview>(); // D108: checks and fixes per document, for the stage
    docTypes: string[] = []; // the bank's types list (Configuration › Document types)
    regulations: RegulationCheck[] = [];
    section: 'documents' | 'regulations' = 'documents';
    stage: StageKey | null = null;
    loading = true;
    failed = false;

    mode: 'structure' | 'table' = 'structure';
    search = '';
    type: string | null = null;
    department: string | null = null;
    status: StatusFilter = 'current';

    closedDepartments = new Set<string>();
    openDocs = new Set<number>();
    openClauses = new Set<number>();
    trees: Record<number, Clause[] | 'loading'> = {};

    ngOnInit(): void {
        const q = this.route.snapshot.queryParamMap;
        this.stage = (q.get('stage') as StageKey) || null;
        if (q.get('section') === 'regulations') this.section = 'regulations';
        this.api
            .list()
            .pipe(finalize(() => (this.loading = false)))
            .subscribe({
                next: (docs) => (this.documents = docs),
                error: () => (this.failed = true)
            });
        this.api
            .overview()
            .pipe(catchError(() => of([])))
            .subscribe((rows) => (this.overview = new Map(rows.map((r) => [r.document_id, r]))));
        this.api
            .documentTypes()
            .pipe(catchError(() => of({ types: [], default: '' })))
            .subscribe((t) => (this.docTypes = t.types));
        this.regulationApi
            .checks()
            .pipe(catchError(() => of([])))
            .subscribe((r) => (this.regulations = r));
    }

    /** null for a superseded version (only the current one has a stage). */
    stageFor(d: LibraryDoc): StageKey | null {
        const o = this.overview.get(d.document_id);
        return o ? stageOf(o) : null;
    }

    next(d: LibraryDoc): NextStep | null {
        const o = this.overview.get(d.document_id);
        return o ? nextStep(o) : null;
    }

    lastCheck(d: LibraryDoc): DocOverview['last_check'] {
        return this.overview.get(d.document_id)?.last_check ?? null;
    }

    go(step: NextStep): void {
        this.router.navigate(step.link, { queryParams: step.query });
    }

    pickStage(key: StageKey | null): void {
        this.stage = key;
        this.router.navigate([], { relativeTo: this.route, queryParams: { stage: key }, queryParamsHandling: 'merge', replaceUrl: true });
    }

    stageCount(key: StageKey | null): number {
        const current = this.latestOnly(this.documents.filter((d) => d.status !== 'superseded'));
        return key ? current.filter((d) => this.stageFor(d) === key).length : current.length;
    }

    openRegulation(r: RegulationCheck): void {
        this.router.navigate([BASE, 'regulation-checks', r.check_id]);
    }

    private distinct(pick: (d: LibraryDoc) => string | null): string[] {
        return [...new Set(this.documents.map(pick).filter((v): v is string => !!v))].sort();
    }

    get types(): string[] {
        return [...new Set([...this.docTypes, ...this.distinct((d) => d.doc_type)])];
    }

    /** One department whatever its capitals or spaces ('Compliance department' = 'Compliance Department'). */
    private deptKey(v: string | null | undefined): string {
        return (v || '').trim().replace(/\s+/g, ' ').toLowerCase();
    }

    get departments(): string[] {
        const shown = new Map<string, string>();
        this.distinct((d) => d.department).forEach((v) => shown.has(this.deptKey(v)) || shown.set(this.deptKey(v), v.trim().replace(/\s+/g, ' ')));
        return [...shown.values()].sort();
    }

    get filtered(): LibraryDoc[] {
        const q = this.search.trim().toLowerCase();
        const matching = this.documents.filter((d) => {
            if (this.status === 'current' ? d.status === 'superseded' : this.status !== 'all' && d.status !== this.status) return false;
            if (this.type && d.doc_type !== this.type) return false;
            if (this.department && this.deptKey(d.department) !== this.deptKey(this.department)) return false;
            if (this.stage && this.stageFor(d) !== this.stage) return false;
            return !q || [d.title, d.code, d.file_name, d.owner, d.department].some((v) => v?.toLowerCase().includes(q));
        });
        return this.latestOnly(matching);
    }

    /** One row per document: the newest version. Earlier ones are on the document's Versions tab. */
    private latestOnly(docs: LibraryDoc[]): LibraryDoc[] {
        const newest = new Map<string, LibraryDoc>();
        docs.forEach((d) => {
            const seen = d.code ? newest.get(d.code) : undefined;
            if (d.code && (!seen || d.document_id > seen.document_id)) newest.set(d.code, d);
        });
        return docs.filter((d) => !d.code || newest.get(d.code) === d);
    }

    versionCount(d: LibraryDoc): number {
        return d.code ? this.documents.filter((x) => x.code === d.code).length : 1;
    }

    get groups(): { name: string; docs: LibraryDoc[]; clauses: number }[] {
        const byKey = new Map<string, { name: string; docs: LibraryDoc[] }>();
        this.filtered.forEach((d) => {
            const key = this.deptKey(d.department) || 'no department';
            const group = byKey.get(key) ?? { name: (d.department || 'No department').trim().replace(/\s+/g, ' '), docs: [] };
            group.docs.push(d);
            byKey.set(key, group);
        });
        return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name)).map(({ name, docs }) => ({ name, docs, clauses: docs.reduce((n, d) => n + (d.clause_count ?? 0), 0) }));
    }

    get kpis() {
        const published = this.documents.filter((d) => d.status === 'published');
        const days = published.map(reviewIn).filter((n): n is number => n !== null);
        return {
            published: published.length,
            clauses: published.reduce((n, d) => n + (d.clause_count ?? 0), 0),
            inReview: this.documents.filter((d) => d.status === 'draft').length,
            overdue: days.filter((n) => n < 0).length,
            dueSoon: days.filter((n) => n >= 0 && n <= 90).length
        };
    }

    get hasFilter(): boolean {
        return !!(this.search || this.type || this.department || this.stage || this.status !== 'current');
    }

    clear(): void {
        this.search = '';
        this.type = this.department = null;
        this.status = 'current';
        this.pickStage(null);
    }

    toggleDepartment(name: string): void {
        this.closedDepartments.has(name) ? this.closedDepartments.delete(name) : this.closedDepartments.add(name);
    }

    toggleDoc(doc: LibraryDoc): void {
        const id = doc.document_id;
        if (this.openDocs.delete(id)) return;
        this.openDocs.add(id);
        if (this.trees[id]) return;
        this.trees[id] = 'loading';
        this.api.get(id).subscribe({
            next: (detail) => (this.trees[id] = withoutDropped(detail.clauses)),
            error: () => {
                delete this.trees[id];
                this.openDocs.delete(id);
            }
        });
    }

    toggleClause(id: number): void {
        this.openClauses.has(id) ? this.openClauses.delete(id) : this.openClauses.add(id);
    }

    tree(id: number): Clause[] {
        const t = this.trees[id];
        return Array.isArray(t) ? t : [];
    }

    below(c: Clause): number {
        return flatten(c.children).length;
    }

    overdue(d: LibraryDoc): boolean {
        return (reviewIn(d) ?? 0) < 0;
    }

    upload(): void {
        this.router.navigate([BASE, 'upload']);
    }

    review(d: LibraryDoc): void {
        this.router.navigate([BASE, 'upload'], { queryParams: { document: d.document_id } });
    }

    open(d: LibraryDoc): void {
        this.router.navigate([BASE, 'library', d.document_id]);
    }
}
