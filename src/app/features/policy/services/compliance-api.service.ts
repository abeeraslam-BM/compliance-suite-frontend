import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import {
    AskResult,
    CheckSuggestions,
    Clause,
    ClauseLocation,
    ClauseUpdate,
    DocCompliance,
    DocDetail,
    DocDetails,
    DocOverview,
    DocReference,
    DocumentDuties,
    DocumentTypes,
    LibraryDoc,
    MissingDocument,
    PageInfo,
    PublishResult,
    RestorePreview,
    AskConversation
} from '../models/library.model';

/** The policy API, proxied from /policyapi to the FastAPI service. */
@Injectable({ providedIn: 'root' })
export class ComplianceApiService {
    readonly baseUrl = '/policyapi';
    private http = inject(HttpClient);

    list(): Observable<LibraryDoc[]> {
        return this.http.get<LibraryDoc[]>(`${this.baseUrl}/documents`);
    }

    get(id: number): Observable<DocDetail> {
        return this.http.get<DocDetail>(`${this.baseUrl}/documents/${id}`).pipe(map((d) => this.fixUrls(d)));
    }

    upload(file: File, reprocess = false): Observable<DocDetail> {
        const form = new FormData();
        form.append('file', file, file.name);
        const params = new HttpParams().set('reprocess', reprocess);
        return this.http.post<DocDetail>(`${this.baseUrl}/documents`, form, { params }).pipe(map((d) => this.fixUrls(d)));
    }

    updateDetails(id: number, details: Partial<DocDetails>): Observable<LibraryDoc> {
        return this.http.put<LibraryDoc>(`${this.baseUrl}/documents/${id}/details`, details);
    }

    publish(id: number): Observable<PublishResult> {
        return this.http.post<PublishResult>(`${this.baseUrl}/documents/${id}/publish`, {});
    }

    updateClause(id: number, clauseId: number, change: ClauseUpdate): Observable<DocDetail> {
        return this.http.patch<DocDetail>(`${this.baseUrl}/documents/${id}/clauses/${clauseId}`, change).pipe(map((d) => this.fixUrls(d)));
    }

    splitClause(id: number, clauseId: number): Observable<DocDetail> {
        return this.http.post<DocDetail>(`${this.baseUrl}/documents/${id}/clauses/${clauseId}/split`, {}).pipe(map((d) => this.fixUrls(d)));
    }

    unsplitClause(id: number, clauseId: number): Observable<DocDetail> {
        return this.http.post<DocDetail>(`${this.baseUrl}/documents/${id}/clauses/${clauseId}/unsplit`, {}).pipe(map((d) => this.fixUrls(d)));
    }

    acceptAll(id: number): Observable<DocDetail> {
        return this.http.post<DocDetail>(`${this.baseUrl}/documents/${id}/clauses/accept-all`, {}).pipe(map((d) => this.fixUrls(d)));
    }

    pages(id: number): Observable<PageInfo> {
        return this.http.get<PageInfo>(`${this.baseUrl}/documents/${id}/pages`);
    }

    pageUrl(id: number, page: number): string {
        return `${this.baseUrl}/documents/${id}/pages/${page}`;
    }

    locate(id: number, clauseId: number): Observable<ClauseLocation> {
        return this.http.get<ClauseLocation>(`${this.baseUrl}/documents/${id}/clauses/${clauseId}/locate`);
    }

    restorePreview(id: number): Observable<RestorePreview> {
        return this.http.get<RestorePreview>(`${this.baseUrl}/documents/${id}/restore-preview`);
    }

    restore(id: number, by: string): Observable<{ document_id: number; replaced: number }> {
        return this.http.post<{ document_id: number; replaced: number }>(`${this.baseUrl}/documents/${id}/restore`, { by });
    }

    ask(question: string, conversationId?: string): Observable<AskResult> {
        return this.http.post<AskResult>(`${this.baseUrl}/ask`, { question, conversation_id: conversationId });
    }

    /** 1.40: the asker's recent conversations, newest first. */
    askConversations(): Observable<AskConversation[]> {
        return this.http.get<AskConversation[]>(`${this.baseUrl}/ask/conversations`);
    }

    askConversation(id: string): Observable<{ conversation_id: string; turns: AskResult[] }> {
        return this.http.get<{ conversation_id: string; turns: AskResult[] }>(`${this.baseUrl}/ask/conversations/${id}`);
    }

    duties(id: number): Observable<DocumentDuties> {
        return this.http.get<DocumentDuties>(`${this.baseUrl}/documents/${id}/duties`);
    }

    /** The bank's document types (Configuration › Document types), for the Type dropdown. */
    documentTypes(): Observable<DocumentTypes> {
        return this.http.get<DocumentTypes>(`${this.baseUrl}/document-types`);
    }

    /** Documents the checked policies refer to that aren't uploaded (regulation and policy checks). */
    missingDocuments(checkId: string): Observable<{ enabled: boolean; documents: MissingDocument[] }> {
        return this.http.get<{ enabled: boolean; documents: MissingDocument[] }>(`${this.baseUrl}/checks/${checkId}/missing-documents`);
    }

    /** D108: every document with its checks and open / accepted fixes, for the stage on Home and Library. */
    overview(): Observable<DocOverview[]> {
        return this.http.get<DocOverview[]>(`${this.baseUrl}/overview/documents`);
    }

    /** D108: the library's "mentioned but not uploaded" list (empty while document types are off). */
    libraryMissing(): Observable<{ enabled: boolean; documents: MissingDocument[] }> {
        return this.http.get<{ enabled: boolean; documents: MissingDocument[] }>(`${this.baseUrl}/overview/missing-documents`);
    }

    compliance(id: number): Observable<DocCompliance> {
        return this.http.get<DocCompliance>(`${this.baseUrl}/documents/${id}/compliance`);
    }

    references(id: number): Observable<{ enabled: boolean; references: DocReference[] }> {
        return this.http.get<{ enabled: boolean; references: DocReference[] }>(`${this.baseUrl}/documents/${id}/references`);
    }

    checkSuggestions(id: number): Observable<CheckSuggestions> {
        return this.http.get<CheckSuggestions>(`${this.baseUrl}/documents/${id}/check-suggestions`);
    }

    /** Image URLs come back root-relative; send them through the proxy. */
    private fixUrls(detail: DocDetail): DocDetail {
        const walk = (clauses: Clause[]) =>
            clauses.forEach((c) => {
                c.content.forEach((p) => {
                    if (p.type === 'image' && p.url.startsWith('/')) p.url = this.baseUrl + p.url;
                });
                walk(c.children);
            });
        walk(detail.clauses);
        return detail;
    }
}

export function flatten(clauses: Clause[]): Clause[] {
    return clauses.flatMap((c) => [c, ...flatten(c.children)]);
}

/** The tree without dropped clauses. */
export function withoutDropped(clauses: Clause[]): Clause[] {
    return clauses.filter((c) => c.review_status !== 'dropped').map((c) => ({ ...c, children: withoutDropped(c.children) }));
}
