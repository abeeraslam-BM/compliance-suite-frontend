import { Injectable, inject } from '@angular/core';
import { SUPPRESS_ERROR_TOAST } from '@/core/interceptors/globalinterceptor.interceptor';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ActiveVersionResponse, AddRegulationBody, AddRegulationResponse, AlertsResponse, BulkDecisionResult, Category, CategoryListResponse, ChangeType, Decision, DecisionBody, DecisionResult, HealthResponse, JobState, MetricsResponse, MonitorJobsResponse, MonitorTriggerResponse, PipelineStatusResponse, RegulationDetail, RegulationDetailResponse, RegulationReview, RegulationsByCategoryResponse, RegulationsQuery, RegulationsResponse, RegulatorStatusResponse, RegulatorsResponse, Run, RunChangesResponse, RunsResponse, ScheduleSetRequest, ScheduleSetResponse, SchedulerJobsResponse, ScopeSetRequest, StalenessResponse, SyncScopeRecord, TriggerResponse, UpdateRegulationBody, UpdateRegulationResponse, UploadRegulationFields, UploadRegulationResponse, VersionStatusResponse, VersionsResponse } from '../models/regulatory.model';

/**
 * The UC-02 crawler API, proxied from /crawlerapi to the FastAPI service (proxy.conf.json in
 * development, nginx.conf in the container). One method per endpoint this front end uses; the
 * docstring of each names the backend route so the two can be kept in step.
 */
@Injectable({ providedIn: 'root' })
export class CrawlerApiService {
    readonly baseUrl = '/crawlerapi';
    private http = inject(HttpClient);

    // ── connection ──────────────────────────────────────────────────────

    /** GET /health: API up and database reachable. */
    health(): Observable<HealthResponse> {
        return this.http.get<HealthResponse>(`${this.baseUrl}/health`);
    }

    // ── regulators and sync jobs ────────────────────────────────────────

    /** GET /trigger/regulators: every regulator the API knows, with its job and status. */
    regulators(): Observable<RegulatorsResponse> {
        return this.http.get<RegulatorsResponse>(`${this.baseUrl}/trigger/regulators`);
    }

    /** GET /trigger/regulators/status: in-memory state of every job (resets when the API restarts). */
    regulatorJobStatus(): Observable<RegulatorStatusResponse> {
        return this.http.get<RegulatorStatusResponse>(`${this.baseUrl}/trigger/regulators/status`);
    }

    /** GET /trigger/monitor/{job}: one job's state in this API process. */
    jobStatus(job: string): Observable<JobState> {
        return this.http.get<JobState>(`${this.baseUrl}/trigger/monitor/${encodeURIComponent(job)}`);
    }

    /**
     * POST /trigger/regulators: start the monitoring run for the given regulators (keys, display
     * names or acronyms). Answers 202 as soon as the jobs have STARTED; poll regulatorJobStatus().
     */
    triggerRegulators(regulators: string[]): Observable<TriggerResponse> {
        return this.http.post<TriggerResponse>(`${this.baseUrl}/trigger/regulators`, { regulators });
    }

    /** GET /trigger/monitor: every monitor job by name, with the in-memory state of each. */
    monitorJobs(): Observable<MonitorJobsResponse> {
        return this.http.get<MonitorJobsResponse>(`${this.baseUrl}/trigger/monitor`);
    }

    /** POST /trigger/monitor/{job}: run one monitor job now. Answers 202 at once; poll jobStatus(). */
    triggerMonitorJob(job: string): Observable<MonitorTriggerResponse> {
        return this.http.post<MonitorTriggerResponse>(`${this.baseUrl}/trigger/monitor/${encodeURIComponent(job)}`, {});
    }

    /** GET /alerts: finished runs whose checks raised a warning or a critical alert, newest first. */
    alerts(opts: { level?: 'warning' | 'critical'; since?: string; limit?: number } = {}): Observable<AlertsResponse> {
        let params = new HttpParams();
        if (opts.level) params = params.set('level', opts.level);
        if (opts.since) params = params.set('since', opts.since);
        params = params.set('limit', opts.limit ?? 50);
        return this.http.get<AlertsResponse>(`${this.baseUrl}/alerts`, { params });
    }

    /** GET /monitoring/staleness: regulators whose newest record is older than their limit. */
    staleness(): Observable<StalenessResponse> {
        return this.http.get<StalenessResponse>(`${this.baseUrl}/monitoring/staleness`);
    }

    /** GET /status/full: the legacy full-pipeline state per regulator. */
    pipelineStatus(): Observable<PipelineStatusResponse> {
        return this.http.get<PipelineStatusResponse>(`${this.baseUrl}/status/full`);
    }

    // ── folder tree ─────────────────────────────────────────────────────

    /** GET /categories/roots: the country folders. */
    rootCategories(): Observable<CategoryListResponse> {
        return this.http.get<CategoryListResponse>(`${this.baseUrl}/categories/roots`);
    }

    /** GET /categories/children/{id}: one folder's direct sub-folders. */
    childCategories(parentId: number): Observable<CategoryListResponse> {
        return this.http.get<CategoryListResponse>(`${this.baseUrl}/categories/children/${parentId}`);
    }

    /**
     * GET /categories/subtree/{id}?include_descendants=false: one category with its parent id,
     * or null when the id is unknown. Used to walk up from a folder to its country.
     */
    category(categoryId: number): Observable<Category | null> {
        return this.http.get<{ categories?: Category[] }>(`${this.baseUrl}/categories/subtree/${categoryId}`, { params: new HttpParams().set('include_descendants', 'false') }).pipe(map((r) => r.categories?.[0] ?? null));
    }

    /** GET /regulations/by-category/{id}: regulations attached directly to one folder. */
    regulationsByCategory(categoryId: number): Observable<RegulationsByCategoryResponse> {
        return this.http.get<RegulationsByCategoryResponse>(`${this.baseUrl}/regulations/by-category/${categoryId}`);
    }

    // ── regulations ─────────────────────────────────────────────────────

    /**
     * GET /regulations: paged list, grouped by country in the response. `regulator` accepts
     * several values (full name or acronym); `country` one name or alpha-3 code. No `limit`
     * means every matching row in one answer. `q`, the published range and `sort`/`order`
     * narrow and order the whole result on the API, not the page.
     */
    regulations(opts: RegulationsQuery = {}): Observable<RegulationsResponse> {
        let params = new HttpParams();
        if (opts.country) params = params.set('country', opts.country);
        for (const r of opts.regulators ?? []) params = params.append('regulator', r);
        if (opts.limit != null) params = params.set('limit', opts.limit);
        if (opts.offset) params = params.set('offset', opts.offset);
        // search, published-date range and sort are applied by the API across every matching row, before paging
        if (opts.q?.trim()) params = params.set('q', opts.q.trim());
        if (opts.publishedFrom) params = params.set('published_from', opts.publishedFrom);
        if (opts.publishedTo) params = params.set('published_to', opts.publishedTo);
        if (opts.sort) params = params.set('sort', opts.sort).set('order', opts.order ?? 'desc');
        return this.http.get<RegulationsResponse>(`${this.baseUrl}/regulations`, { params });
    }

    /**
     * GET /regulations/{id}/review (CHG-008): why the injection guard held a row. Quiet on failure:
     * the gateway has no rule for this route yet, and the review page says so instead of toasting.
     */
    review(id: number): Observable<RegulationReview> {
        return this.http.get<RegulationReview>(`${this.baseUrl}/regulations/${id}/review`, { context: new HttpContext().set(SUPPRESS_ERROR_TOAST, true) });
    }

    /** GET /regulation/{id}: one record with its document and folder placement. */
    regulation(id: number): Observable<RegulationDetail> {
        return this.http.get<RegulationDetailResponse>(`${this.baseUrl}/regulation/${id}`).pipe(map((r) => r.data));
    }

    /** GET /regulation/{id}/versions: every stored content version, newest first. */
    versions(id: number, includeDetails = true): Observable<VersionsResponse> {
        const params = new HttpParams().set('include_details', includeDetails);
        return this.http.get<VersionsResponse>(`${this.baseUrl}/regulation/${id}/versions`, { params });
    }

    /** GET /regulation/{id}/versions/active: the version marked active, with its content. */
    activeVersion(id: number): Observable<ActiveVersionResponse> {
        return this.http.get<ActiveVersionResponse>(`${this.baseUrl}/regulation/${id}/versions/active`);
    }

    /** PATCH /regulation/{id}/versions/{version}/status: mark one stored version active or inactive. */
    setVersionStatus(id: number, versionId: number, status: 'active' | 'inactive'): Observable<VersionStatusResponse> {
        return this.http.patch<VersionStatusResponse>(`${this.baseUrl}/regulation/${id}/versions/${versionId}/status`, { status });
    }

    /** POST /regulations/add: create a record by hand. `duplicate: true` when title and regulator already exist. */
    addRegulation(body: AddRegulationBody): Observable<AddRegulationResponse> {
        return this.http.post<AddRegulationResponse>(`${this.baseUrl}/regulations/add`, body);
    }

    /** PUT /regulations/{id}: change the fields given (status included); the rest stay as they are. */
    updateRegulation(id: number, body: UpdateRegulationBody): Observable<UpdateRegulationResponse> {
        return this.http.put<UpdateRegulationResponse>(`${this.baseUrl}/regulations/${id}`, body);
    }

    /**
     * POST /upload-regulation (multipart): a PDF or DOCX. The API extracts the text and the
     * metadata and stores the record. `skip_analysis` is always true here: the analysis belongs
     * to UC-15 and is started from its own screens.
     */
    uploadRegulation(file: File, fields: UploadRegulationFields): Observable<UploadRegulationResponse> {
        const form = new FormData();
        form.append('file', file, file.name);
        form.append('regulator', fields.regulator);
        form.append('skip_analysis', 'true');
        if (fields.source_system) form.append('source_system', fields.source_system);
        if (fields.category) form.append('category', fields.category);
        if (fields.compliancecategory_id != null) form.append('compliancecategory_id', String(fields.compliancecategory_id));
        if (fields.document_url) form.append('document_url', fields.document_url);
        return this.http.post<UploadRegulationResponse>(`${this.baseUrl}/upload-regulation`, form);
    }

    // ── runs and review decisions ───────────────────────────────────────

    /** GET /runs: stored job runs, newest first. */
    runs(opts: { regulator?: string; job?: string; state?: string; alert?: string; limit?: number; offset?: number } = {}): Observable<RunsResponse> {
        let params = new HttpParams();
        if (opts.regulator) params = params.set('regulator', opts.regulator);
        if (opts.job) params = params.set('job', opts.job);
        if (opts.state) params = params.set('state', opts.state);
        if (opts.alert) params = params.set('alert', opts.alert);
        params = params.set('limit', opts.limit ?? 50);
        if (opts.offset) params = params.set('offset', opts.offset);
        return this.http.get<RunsResponse>(`${this.baseUrl}/runs`, { params });
    }

    /** GET /runs/{id}: one run with its change counts. */
    run(runId: number): Observable<Run> {
        return this.http.get<Run>(`${this.baseUrl}/runs/${runId}`);
    }

    /** GET /runs/{id}/changes: the new, modified and deleted documents of one run. */
    runChanges(runId: number, opts: { type?: ChangeType; decision?: Decision; limit?: number; offset?: number } = {}): Observable<RunChangesResponse> {
        let params = new HttpParams();
        if (opts.type) params = params.set('type', opts.type);
        if (opts.decision) params = params.set('decision', opts.decision);
        params = params.set('limit', opts.limit ?? 500);
        if (opts.offset) params = params.set('offset', opts.offset);
        return this.http.get<RunChangesResponse>(`${this.baseUrl}/runs/${runId}/changes`, { params });
    }

    /** POST /runs/{id}/changes/{change}/decision: accept or reject one change. */
    decide(runId: number, changeId: number, body: DecisionBody): Observable<DecisionResult> {
        return this.http.post<DecisionResult>(`${this.baseUrl}/runs/${runId}/changes/${changeId}/decision`, body);
    }

    /** POST /runs/{id}/decisions: accept or reject several changes; each is decided on its own. */
    decideMany(runId: number, changeIds: number[], body: DecisionBody): Observable<BulkDecisionResult> {
        return this.http.post<BulkDecisionResult>(`${this.baseUrl}/runs/${runId}/decisions`, { ...body, change_ids: changeIds });
    }

    // ── schedule and counters ───────────────────────────────────────────

    /** GET /scheduler/jobs: config/scheduler.yml plus the application's overrides, with next firing times. */
    schedulerJobs(): Observable<SchedulerJobsResponse> {
        return this.http.get<SchedulerJobsResponse>(`${this.baseUrl}/scheduler/jobs`);
    }

    /** PUT /scheduler/jobs/{job} (CHG-034): set one job's schedule; the scheduler picks it up within ten seconds. */
    setSchedule(job: string, body: ScheduleSetRequest): Observable<ScheduleSetResponse> {
        return this.http.put<ScheduleSetResponse>(`${this.baseUrl}/scheduler/jobs/${encodeURIComponent(job)}`, body);
    }

    /** GET /sync/scope (CHG-038): which regulators this installation follows. No toast on failure: the page falls back to its browser copy and says so. */
    syncScope(): Observable<SyncScopeRecord> {
        return this.http.get<SyncScopeRecord>(`${this.baseUrl}/sync/scope`, { context: new HttpContext().set(SUPPRESS_ERROR_TOAST, true) });
    }

    /** PUT /sync/scope (CHG-038): set the installation's scope; the scheduler stops the other regulators' jobs within ten seconds. */
    setSyncScope(body: ScopeSetRequest): Observable<SyncScopeRecord> {
        return this.http.put<SyncScopeRecord>(`${this.baseUrl}/sync/scope`, body, { context: new HttpContext().set(SUPPRESS_ERROR_TOAST, true) });
    }

    /** DELETE /sync/scope (CHG-038): follow every regulator again. */
    clearSyncScope(): Observable<SyncScopeRecord> {
        return this.http.delete<SyncScopeRecord>(`${this.baseUrl}/sync/scope`);
    }

    /** GET /metrics: job history and the number of changes still pending review. */
    metrics(): Observable<MetricsResponse> {
        return this.http.get<MetricsResponse>(`${this.baseUrl}/metrics`);
    }
}
