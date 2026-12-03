import { Injectable, inject } from '@angular/core';
import { CheckReferences, RegulationArticle } from '../models/regulation-check.model';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Recalculated, ScoringRules, ScoringSettings, ScoringVersion } from '../models/regulation-check.model';
import { ColumnMap, LibraryItem, LibraryRoot, RequirementsPreview, SavedMapping, Uc2InboxItem } from '../models/regulation-check.model';
import { Changes, Decision, FeedbackOptions, FindingDetail, FindingRow, ItemsPage, NewCheck, RegulationCheck, RegulationSummary, Regulator, RequirementRow, ScopeDocument, Tab, Moved } from '../models/regulation-check.model';

/** Regulation-check screens -> uc-108_PolicyModule FastAPI (dev proxy /policyapi -> :8000). */
@Injectable({ providedIn: 'root' })
export class RegulationCheckApiService {
    private readonly baseUrl = '/policyapi';
    private http = inject(HttpClient);

    /** One row per regulation (latest version + its versions); archived = the archived checks instead. */
    checks(archived = false): Observable<RegulationCheck[]> {
        return this.http.get<RegulationCheck[]>(`${this.baseUrl}/checks`, { params: new HttpParams().set('archived', String(archived)) });
    }

    /** A17: stop a queued or running check (it ends as failed, "Cancelled by ..."). Works for policy checks too. */
    cancel(checkId: string, by: string): Observable<{ cancelled: boolean }> {
        return this.http.post<{ cancelled: boolean }>(`${this.baseUrl}/checks/${checkId}/cancel`, { by });
    }

    archive(checkId: string, by: string, restore = false): Observable<RegulationCheck> {
        return this.http.post<RegulationCheck>(`${this.baseUrl}/checks/${checkId}/${restore ? 'restore' : 'archive'}`, { by });
    }

    /** A6: the severity / priority rules in force (version null = defaults), with the defaults and labels. */
    scoring(): Observable<ScoringSettings> {
        return this.http.get<ScoringSettings>(`${this.baseUrl}/settings/scoring`);
    }

    saveScoring(rules: ScoringRules, by: string, note?: string): Observable<ScoringVersion> {
        return this.http.put<ScoringVersion>(`${this.baseUrl}/settings/scoring`, { rules, by, note });
    }

    scoringHistory(): Observable<ScoringVersion[]> {
        return this.http.get<ScoringVersion[]>(`${this.baseUrl}/settings/scoring/history`);
    }

    /** Applies the rules in force to finished checks' findings (one check, or all); code only, decisions untouched. */
    recalculate(by: string, checkId?: string): Observable<{ checks: Recalculated[] }> {
        return this.http.post<{ checks: Recalculated[] }>(`${this.baseUrl}/settings/scoring/recalculate`, { by, check_id: checkId ?? null });
    }

    references(checkId: string): Observable<CheckReferences> {
        return this.http.get<CheckReferences>(`${this.baseUrl}/checks/${checkId}/references`);
    }

    articles(checkId: string): Observable<RegulationArticle[]> {
        return this.http.get<RegulationArticle[]>(`${this.baseUrl}/checks/${checkId}/articles`);
    }

    check(checkId: string): Observable<RegulationCheck> {
        return this.http.get<RegulationCheck>(`${this.baseUrl}/checks/${checkId}`);
    }

    items<T = FindingRow | RequirementRow>(
        checkId: string,
        tab: Tab,
        filters: { priority?: string | null; owner?: string | null; kind?: string | null; q?: string | null; page?: number; size?: number; hide_scope_note?: boolean } = {}
    ): Observable<ItemsPage<T>> {
        let params = new HttpParams().set('tab', tab);
        for (const [key, value] of Object.entries(filters)) {
            if (value !== null && value !== undefined && value !== '') params = params.set(key, String(value));
        }
        return this.http.get<ItemsPage<T>>(`${this.baseUrl}/checks/${checkId}/items`, { params });
    }

    /** Regulations checked so far, latest version each (D61). */
    regulations(): Observable<RegulationSummary[]> {
        return this.http.get<RegulationSummary[]>(`${this.baseUrl}/regulations`);
    }

    changes(checkId: string): Observable<Changes> {
        return this.http.get<Changes>(`${this.baseUrl}/checks/${checkId}/changes`);
    }

    finding(findingId: string): Observable<FindingDetail> {
        return this.http.get<FindingDetail>(`${this.baseUrl}/findings/${findingId}`);
    }

    /** The owner's decision on a finding: accept / edit / override / undo (D63). */
    /** A23: judge the finding's obligations against picked policies / sections / clauses (changes nothing). */
    recheck(findingId: string, body: { by: string; documents: number[]; sections: number[]; clauses: number[] }): Observable<RecheckResult> {
        return this.http.post<RecheckResult>(`${this.baseUrl}/findings/${findingId}/recheck`, body);
    }

    decide(findingId: string, body: { kind: string; by: string; text?: string | null; places?: string[]; pick?: string | null; note?: string | null }): Observable<{ decision: Decision | null }> {
        return this.http.post<{ decision: Decision | null }>(`${this.baseUrl}/findings/${findingId}/feedback`, body);
    }

    /** D82: move the fix to another possible place of its requirements. */
    place(findingId: string, body: { location_id: number; by: string; note?: string | null }): Observable<{ moved: Moved | null }> {
        return this.http.post<{ moved: Moved | null }>(`${this.baseUrl}/findings/${findingId}/place`, body);
    }

    feedbackOptions(): Observable<FeedbackOptions> {
        return this.http.get<FeedbackOptions>(`${this.baseUrl}/feedback/options`);
    }

    regulators(): Observable<Regulator[]> {
        return this.http.get<Regulator[]>(`${this.baseUrl}/regulators`);
    }

    documents(): Observable<ScopeDocument[]> {
        return this.http.get<ScopeDocument[]>(`${this.baseUrl}/documents`, { params: new HttpParams().set('status', 'published') });
    }

    /** How a requirements file would be read: columns, first rows, our guess, a saved mapping for its headings. */
    previewRequirements(file: File, header?: boolean): Observable<RequirementsPreview> {
        const form = new FormData();
        form.append('file', file, file.name);
        if (header !== undefined) form.append('header', String(header));
        return this.http.post<RequirementsPreview>(`${this.baseUrl}/requirements/preview`, form);
    }

    mappings(): Observable<SavedMapping[]> {
        return this.http.get<SavedMapping[]>(`${this.baseUrl}/requirements/mappings`);
    }

    editMapping(id: number, mapping: ColumnMap, by: string | null): Observable<SavedMapping> {
        return this.http.put<SavedMapping>(`${this.baseUrl}/requirements/mappings/${id}`, { mapping, by });
    }

    deleteMapping(id: number): Observable<{ deleted: number }> {
        return this.http.delete<{ deleted: number }>(`${this.baseUrl}/requirements/mappings/${id}`);
    }

    /** The .xlsx template (ID, Requirement, Article, Type). */
    readonly templateUrl = '/policyapi/requirements/template';

    /** D127: the regulatory library: countries and regulators, a folder's contents, a check of one regulation. */
    libraryRoots(): Observable<LibraryRoot[]> {
        return this.http.get<LibraryRoot[]>(`${this.baseUrl}/regulatory-library/roots`);
    }

    libraryFolder(id: string): Observable<LibraryItem[]> {
        return this.http.get<LibraryItem[]>(`${this.baseUrl}/regulatory-library/folders/${id}`);
    }

    libraryCheck(id: number, body: { documents: number[] | null; submitted_by: string | null }): Observable<{ check_id: string; status: string }> {
        return this.http.post<{ check_id: string; status: string }>(`${this.baseUrl}/regulatory-library/regulations/${id}/check`, body);
    }

    /** D127: the "New in the regulatory library" list. */
    uc2Inbox(): Observable<{ items: Uc2InboxItem[]; watch_hours: number }> {
        return this.http.get<{ items: Uc2InboxItem[]; watch_hours: number }>(`${this.baseUrl}/regulatory-library/inbox`);
    }

    uc2InboxRefresh(): Observable<{ new: number; changed: number; items: Uc2InboxItem[] }> {
        return this.http.post<{ new: number; changed: number; items: Uc2InboxItem[] }>(`${this.baseUrl}/regulatory-library/inbox/refresh`, {});
    }

    uc2InboxDismiss(id: number, by: string): Observable<{ items: Uc2InboxItem[] }> {
        return this.http.post<{ items: Uc2InboxItem[] }>(`${this.baseUrl}/regulatory-library/inbox/${id}/dismiss`, { by });
    }

    upload(check: NewCheck): Observable<{ check_id: string; status: string }> {
        const form = new FormData();
        form.append('title', check.title);
        form.append('regulator', check.regulator);
        if (check.description) form.append('description', check.description);
        if (check.effective_date) form.append('effective_date', check.effective_date);
        if (check.issued_on) form.append('issued_on', check.issued_on);
        if (check.departments?.length) form.append('departments', JSON.stringify(check.departments));
        if (check.documents?.length) form.append('documents', JSON.stringify(check.documents));
        if (check.submitted_by) form.append('submitted_by', check.submitted_by);
        if (check.version_of) form.append('version_of', check.version_of);
        if (check.requirements_file) form.append('requirements_file', check.requirements_file, check.requirements_file.name);
        if (check.requirements_file && check.requirements_mapping) form.append('requirements_mapping', JSON.stringify(check.requirements_mapping));
        const rows = (check.requirement_rows ?? []).filter((r) => r.text.trim());
        if (rows.length) form.append('requirements', JSON.stringify(rows));
        if ((rows.length || check.requirements_file) && check.fill_uncovered !== undefined) form.append('fill_uncovered', String(check.fill_uncovered));
        for (const file of check.files) form.append('files', file, file.name);
        return this.http.post<{ check_id: string; status: string }>(`${this.baseUrl}/checks`, form);
    }
}

/** A23: the result of "Check against other clauses". */
export interface RecheckResult {
    requirements: {
        requirement_id: number;
        text: string;
        before: string | null;
        verdict: string;
        reasoning: string | null;
        quotes: { clause_id: number; document_id: number; document: string; section: string; quote: string | null }[];
        read: { clauses: number; found: number; picked: number };
    }[];
    all_covered: boolean;
    note: string;
}
