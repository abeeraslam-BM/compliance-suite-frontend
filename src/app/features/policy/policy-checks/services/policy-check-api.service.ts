import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { PolicyCheck, PolicyMap, PolicyOptions, ScopePreview, VersionChanges } from '../models/policy-check.model';

/** Policy -> Regulation screens -> uc-108_PolicyModule FastAPI (dev proxy /policyapi -> :8000). */
@Injectable({ providedIn: 'root' })
export class PolicyCheckApiService {
    private readonly baseUrl = '/policyapi';
    private http = inject(HttpClient);

    options(documentId?: number | null): Observable<PolicyOptions> {
        const params = documentId ? new HttpParams().set('document_id', String(documentId)) : undefined;
        return this.http.get<PolicyOptions>(`${this.baseUrl}/policy-checks/options`, { params });
    }

    preview(documentId: number, country: string, regulators: string[]): Observable<ScopePreview> {
        return this.http.post<ScopePreview>(`${this.baseUrl}/policy-checks/preview`, { document_id: documentId, country, regulators });
    }

    /** regulations: the preview's check_ids to use; left out = all of these regulators' regulations. */
    start(documentId: number, country: string, regulators: string[], by: string, regulations?: string[]): Observable<{ check_id: string; status: string }> {
        return this.http.post<{ check_id: string; status: string }>(`${this.baseUrl}/policy-checks`, { document_id: documentId, country, regulators, by, regulations });
    }

    checks(archived = false): Observable<PolicyCheck[]> {
        return this.http.get<PolicyCheck[]>(`${this.baseUrl}/policy-checks`, { params: new HttpParams().set('archived', String(archived)) });
    }

    check(checkId: string): Observable<PolicyCheck> {
        return this.http.get<PolicyCheck>(`${this.baseUrl}/policy-checks/${checkId}`);
    }

    map(checkId: string): Observable<PolicyMap> {
        return this.http.get<PolicyMap>(`${this.baseUrl}/policy-checks/${checkId}/map`);
    }

    changes(checkId: string): Observable<VersionChanges | null> {
        return this.http.get<VersionChanges | null>(`${this.baseUrl}/policy-checks/${checkId}/changes`);
    }

    archive(checkId: string, by: string, restore = false): Observable<unknown> {
        return this.http.post(`${this.baseUrl}/policy-checks/${checkId}/${restore ? 'restore' : 'archive'}`, { by });
    }
}
