import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, finalize, of } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TabsModule } from 'primeng/tabs';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { CurrentUserService } from '@/core/services/current-user.service';
import { ClauseViewerComponent } from '../../components/clause-viewer.component';
import { ComplianceApiService, flatten } from '../../services/compliance-api.service';
import { DocCompliance, DocDetail, DocOverview, DocReference, LibraryDoc, MappedClause, RestorePreview } from '../../models/library.model';
import { StageBarComponent } from '../../components/stage-bar.component';
import { NextStep, StageKey, nextStep, stageLabel, stageOf, stageTone } from '../../utils/stage';
import { BASE, reviewIn, statusLabel, statusTone, verdictLabel, verdictTone, visibilityLabel } from '../../utils/display';

type Tab = 'clauses' | 'compliance' | 'details' | 'versions' | 'duties';

/** One document: clauses beside the original pages, details, versions, and the duties its clauses serve. */
@Component({
    selector: 'app-pc-document',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, SelectModule, TableModule, TabsModule, TagModule, TooltipModule, ClauseViewerComponent, StageBarComponent],
    templateUrl: './document.component.html'
})
export class DocumentComponent implements OnInit {
    private api = inject(ComplianceApiService);
    private currentUser = inject(CurrentUserService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);

    readonly statusLabel = statusLabel;
    readonly statusTone = statusTone;
    readonly verdictLabel = verdictLabel;
    readonly verdictTone = verdictTone;
    readonly visibilityLabel = visibilityLabel;
    readonly stageLabel = stageLabel;
    readonly stageTone = stageTone;

    detail: DocDetail | null = null;
    versions: LibraryDoc[] = [];
    loading = true;
    notFound = false;
    tab: Tab = 'clauses';
    focusClauseId: number | null = null;

    mapLoading = false;
    mapFailed = false;
    mapClauses: MappedClause[] = [];
    mapRegulations: string[] = [];
    mapRegulation: string | null = null;
    private mapFor: number | null = null;

    // D108: stage, compliance per regulation, references both ways
    overview: DocOverview | null = null;
    compliance: DocCompliance | null = null;
    complianceFailed = false;
    refersTo: DocReference[] = [];
    referencesOn = false;

    restorePlan: RestorePreview | null = null;
    restoreBusy = false;
    restoreError = '';

    ngOnInit(): void {
        // the page stays open when moving between versions, so follow the id
        this.route.paramMap.subscribe((params) => {
            this.focusClauseId = Number(this.route.snapshot.queryParamMap.get('clause')) || null;
            this.load(Number(params.get('id')));
        });
    }

    private load(id: number): void {
        this.loading = true;
        this.notFound = false;
        const asked = this.route.snapshot.queryParamMap.get('tab') as Tab | null;
        this.tab = asked && ['clauses', 'compliance', 'details', 'versions', 'duties'].includes(asked) ? asked : 'clauses';
        this.overview = this.compliance = null;
        this.complianceFailed = false;
        this.refersTo = [];
        this.loadFlow(id);
        this.restorePlan = null;
        this.restoreError = '';
        this.api
            .get(id)
            .pipe(finalize(() => (this.loading = false)))
            .subscribe({
                next: (detail) => {
                    this.detail = detail;
                    this.loadVersions(detail.document);
                },
                error: () => (this.notFound = true)
            });
    }

    private loadFlow(id: number): void {
        this.api
            .overview()
            .pipe(catchError(() => of([] as DocOverview[])))
            .subscribe((rows) => (this.overview = rows.find((r) => r.document_id === id) ?? null));
        this.api.compliance(id).subscribe({ next: (c) => (this.compliance = c), error: () => (this.complianceFailed = true) });
        this.api
            .references(id)
            .pipe(catchError(() => of({ enabled: false, references: [] as DocReference[] })))
            .subscribe((r) => {
                this.referencesOn = r.enabled;
                this.refersTo = r.references;
            });
    }

    /** The stage; a superseded version shows none. */
    get stage(): StageKey | null {
        return this.overview ? stageOf(this.overview) : null;
    }

    get next(): NextStep | null {
        return this.overview ? nextStep(this.overview) : null;
    }

    go(step: NextStep): void {
        if (step.link.join('/') === [BASE, 'library', this.doc?.document_id].join('/')) {
            this.selectTab((step.query?.['tab'] as string) ?? 'clauses');
            return;
        }
        this.router.navigate(step.link, { queryParams: step.query });
    }

    /** Versions oldest first, for the lifecycle strip. */
    get lifecycle(): LibraryDoc[] {
        return [...this.versions].sort((a, b) => a.document_id - b.document_id);
    }

    get notCheckedNames(): string {
        const list = this.compliance?.not_checked ?? [];
        return (
            list
                .slice(0, 3)
                .map((x) => x.title)
                .join('; ') + (list.length > 3 ? '…' : '')
        );
    }

    openCheck(row: { kind: string; check_id: string }): void {
        this.router.navigate([BASE, row.kind === 'policy' ? 'policy-checks' : 'regulation-checks', row.check_id]);
    }

    uploadReferenced(r: DocReference): void {
        this.router.navigate([BASE, 'upload'], { queryParams: { title: r.title ?? r.referenced_title, type: r.kind ?? '', by: this.doc?.title ?? null, back: this.router.url } });
    }

    openDocumentId(id: number): void {
        this.router.navigate([BASE, 'library', id]);
    }

    private loadVersions(doc: LibraryDoc): void {
        this.versions = [doc];
        if (!doc.code) return;
        this.api.list().subscribe((docs) => {
            this.versions = docs.filter((d) => d.code === doc.code).sort((a, b) => b.document_id - a.document_id);
        });
    }

    get doc(): LibraryDoc | null {
        return this.detail?.document ?? null;
    }

    get clauseCount(): number {
        return flatten(this.detail?.clauses ?? []).filter((c) => c.review_status !== 'dropped').length;
    }

    get overdue(): boolean {
        return !!this.doc && (reviewIn(this.doc) ?? 0) < 0;
    }

    /** The version in use: the published one (a restored older version included), else the newest upload. */
    get newest(): LibraryDoc | null {
        const current = this.versions.find((v) => v.status === 'published') ?? this.versions[0];
        return current && this.doc && current.document_id !== this.doc.document_id ? current : null;
    }

    get facts(): { label: string; value: string | null; mono?: boolean }[] {
        const d = this.doc;
        if (!d) return [];
        const date = (v: string | null) => (v ? new Date(v + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : null);
        return [
            { label: 'Document code', value: d.code, mono: true },
            { label: 'Type', value: d.doc_type },
            { label: 'Department', value: d.department },
            { label: 'Owner', value: d.owner },
            { label: 'Version', value: d.version ? `v${d.version}` : null },
            { label: 'Approved by', value: d.approved_by },
            { label: 'Approval date', value: date(d.approval_date) },
            { label: 'Effective date', value: date(d.effective_date) },
            { label: 'Next review', value: date(d.review_date) },
            { label: 'Status in the document', value: d.doc_status },
            { label: 'Visibility', value: visibilityLabel(d.visibility) },
            { label: 'Library status', value: statusLabel(d.status) },
            { label: 'Source file', value: d.file_name },
            { label: 'Uploaded', value: d.uploaded_at ? new Date(d.uploaded_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : null }
        ];
    }

    selectTab(value: string | number): void {
        this.tab = value as Tab;
        if (this.tab === 'duties') this.loadDuties();
    }

    private loadDuties(): void {
        const id = this.doc?.document_id;
        if (!id || this.mapFor === id) return;
        this.mapFor = id;
        this.mapClauses = [];
        this.mapRegulations = [];
        this.mapRegulation = null;
        this.mapFailed = false;
        this.mapLoading = true;
        this.api
            .duties(id)
            .pipe(finalize(() => (this.mapLoading = false)))
            .subscribe({
                next: (map) => {
                    this.mapClauses = map.clauses;
                    this.mapRegulations = map.regulations;
                },
                error: () => (this.mapFailed = true)
            });
    }

    /** Clauses with the duties of the chosen regulation only, or all. */
    get shownMap(): MappedClause[] {
        const pick = this.mapRegulation;
        if (!pick) return this.mapClauses;
        return this.mapClauses.map((c) => ({ ...c, duties: c.duties.filter((d) => d.regulation === pick) })).filter((c) => c.duties.length);
    }

    previewRestore(): void {
        if (!this.doc) return;
        this.restoreBusy = true;
        this.restoreError = '';
        this.currentUser.load().subscribe();
        this.api
            .restorePreview(this.doc.document_id)
            .pipe(finalize(() => (this.restoreBusy = false)))
            .subscribe({
                next: (p) => (this.restorePlan = p),
                error: (e) => (this.restoreError = e?.error?.detail ?? 'Could not work out what restoring would change.')
            });
    }

    confirmRestore(): void {
        if (!this.restorePlan) return;
        const id = this.restorePlan.document_id;
        const by = this.currentUser.profile()?.name ?? 'Unknown user';
        this.restoreBusy = true;
        this.api
            .restore(id, by)
            .pipe(finalize(() => (this.restoreBusy = false)))
            .subscribe({
                next: () => this.load(id),
                error: (e) => (this.restoreError = e?.error?.detail ?? 'Could not restore this version.')
            });
    }

    continueReview(): void {
        if (this.doc) this.router.navigate([BASE, 'upload'], { queryParams: { document: this.doc.document_id } });
    }

    uploadNewVersion(): void {
        this.router.navigate([BASE, 'upload']);
    }

    get backLabel(): string {
        return this.route.snapshot.queryParamMap.get('from') === 'ask' ? 'Back to your answers' : 'Back to library';
    }

    back(): void {
        this.router.navigate([BASE, this.route.snapshot.queryParamMap.get('from') === 'ask' ? 'ask' : 'library']);
    }

    runCheck(): void {
        if (this.doc) this.router.navigate([BASE, 'policy-checks', 'new'], { queryParams: { document: this.doc.document_id } });
    }

    open(doc: LibraryDoc): void {
        this.router.navigate([BASE, 'library', doc.document_id]);
    }
}
