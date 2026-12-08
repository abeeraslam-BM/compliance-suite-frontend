import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpHeaders, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { SUPPRESS_ERROR_TOAST } from '@/core/interceptors/globalinterceptor.interceptor';
import {
    AboutResponse,
    Activity,
    ActivityFilters,
    ActivityResponse,
    AnalysisListResponse,
    AnalysisRequest,
    ArchiveResponse,
    ExportFile,
    ExportFormat,
    ExportTable,
    FlagsResponse,
    Job,
    JobView,
    Page,
    RegisterActivityFilters,
    RegisterActivityRow,
    RegisterFilterValues,
    RegisterRequirement,
    RegisterRequirementFilters,
    RegisterRequirementRow,
    RequirementDetail,
    RequirementFilters,
    RequirementRow,
    SectionsResponse,
    StartResponse,
    UploadFields,
    ModelOptions
} from '../models/analysis.model';

/**
 * Options for a call. The suite's error toast expects another error shape and can't read UC-15's,
 * so screens pass `quiet` and show `uc15ErrorText(err)` themselves.
 */
export interface PollOptions {
    /** A failure shows no error toast (the screen shows its own message). */
    quiet?: boolean;
}

/**
 * The UC-15 service, through the suite gateway at /uc15api (proxy.conf.json in development,
 * nginx.conf in the container; UC-15 answers only calls the gateway signs, docs/11 §5). One method
 * per gateway route in compliance-suite-gateway/gateway/routes/uc15.yaml; the docstring of each
 * names the UC-15 route. Corrections, the review queue and pause/resume are left out until UC-15
 * opens them to people.
 */
@Injectable({ providedIn: 'root' })
export class Uc15ApiService {
    readonly baseUrl = '/uc15api';
    private http = inject(HttpClient);

    // ── analyses ────────────────────────────────────────────────────────

    /** GET /v1/analyses: the caller's analyses, one row per regulation with its earlier versions. */
    analyses(archived = false, opts: PollOptions = {}): Observable<AnalysisListResponse> {
        return this.http.get<AnalysisListResponse>(`${this.baseUrl}/v1/analyses`, { params: new HttpParams().set('archived', archived), context: this.context(opts) });
    }

    /** GET /v1/analyses/activity: the caller's analyses that ended in the last 7 days (at most 30). */
    activity(opts: PollOptions = {}): Observable<ActivityResponse> {
        return this.http.get<ActivityResponse>(`${this.baseUrl}/v1/analyses/activity`, { context: this.context(opts) });
    }

    /** GET /v1/analyses/{job_id}: state and progress; summary counts and the AI disclosure once done. */
    analysis(jobId: string, opts: PollOptions = {}): Observable<JobView> {
        return this.http.get<JobView>(this.job(jobId), { context: this.context(opts) });
    }

    /** POST /v1/analyses: start an analysis from text, HTML or sections (202 with the job). */
    start(body: AnalysisRequest, idempotencyKey?: string, opts: PollOptions = {}): Observable<StartResponse> {
        return this.http.post<StartResponse>(`${this.baseUrl}/v1/analyses`, body, { headers: this.idempotency(idempotencyKey), context: this.context(opts) });
    }

    /** POST /v1/analyses/upload: start an analysis from PDF or Word files, other fields as JSON in `request`. */
    upload(files: File[], fields: UploadFields = {}, previousFiles: File[] = [], idempotencyKey?: string, opts: PollOptions = {}): Observable<StartResponse> {
        const form = new FormData();
        files.forEach((f) => form.append('files', f, f.name));
        previousFiles.forEach((f) => form.append('previous_files', f, f.name));
        form.append('request', JSON.stringify(fields));
        return this.http.post<StartResponse>(`${this.baseUrl}/v1/analyses/upload`, form, { headers: this.idempotency(idempotencyKey), context: this.context(opts) });
    }

    /** POST /v1/analyses/{job_id}/cancel: queued stops now, running stops before its next model call. */
    cancel(jobId: string, opts: PollOptions = {}): Observable<Job> {
        return this.http.post<Job>(`${this.job(jobId)}/cancel`, null, { context: this.context(opts) });
    }

    /** POST /v1/analyses/{job_id}/archive: hide an ended analysis from the list. */
    archive(jobId: string, opts: PollOptions = {}): Observable<ArchiveResponse> {
        return this.http.post<ArchiveResponse>(`${this.job(jobId)}/archive`, null, { context: this.context(opts) });
    }

    /** POST /v1/analyses/{job_id}/restore: show an archived analysis again. */
    restore(jobId: string, opts: PollOptions = {}): Observable<ArchiveResponse> {
        return this.http.post<ArchiveResponse>(`${this.job(jobId)}/restore`, null, { context: this.context(opts) });
    }

    // ── a finished result ───────────────────────────────────────────────

    /** GET /v1/analyses/{job_id}/requirements: a page of requirements, each with its activity's headline. */
    requirements(jobId: string, filters: RequirementFilters = {}, opts: PollOptions = {}): Observable<Page<RequirementRow>> {
        return this.http.get<Page<RequirementRow>>(`${this.job(jobId)}/requirements`, { params: this.params(filters), context: this.context(opts) });
    }

    /** GET /v1/analyses/{job_id}/requirements/{local_id}: one requirement, its activity and its source text. */
    requirement(jobId: string, localId: string, opts: PollOptions = {}): Observable<RequirementDetail> {
        return this.http.get<RequirementDetail>(`${this.job(jobId)}/requirements/${encodeURIComponent(localId)}`, { context: this.context(opts) });
    }

    /** GET /v1/analyses/{job_id}/activities: a page of activity decisions (needed ones by default). */
    activities(jobId: string, filters: ActivityFilters = {}, opts: PollOptions = {}): Observable<Page<Activity>> {
        return this.http.get<Page<Activity>>(`${this.job(jobId)}/activities`, { params: this.params(filters), context: this.context(opts) });
    }

    /** GET /v1/analyses/{job_id}/flags: flagged sections, failed steps, selection, gap check, reviewer. */
    flags(jobId: string, opts: PollOptions = {}): Observable<FlagsResponse> {
        return this.http.get<FlagsResponse>(`${this.job(jobId)}/flags`, { context: this.context(opts) });
    }

    /** GET /v1/analyses/{job_id}/sections: each section's comparison status and how each document was read. */
    sections(jobId: string, opts: PollOptions = {}): Observable<SectionsResponse> {
        return this.http.get<SectionsResponse>(`${this.job(jobId)}/sections`, { context: this.context(opts) });
    }

    /** GET /v1/analyses/{job_id}/export: the result as Excel, CSV (one table) or JSON, with the AI notice. */
    export(jobId: string, format: ExportFormat = 'xlsx', table: ExportTable = 'requirements', opts: PollOptions = {}): Observable<ExportFile> {
        let params = new HttpParams().set('format', format);
        if (format === 'csv') params = params.set('table', table);
        return this.http
            .get(`${this.job(jobId)}/export`, { params, observe: 'response', responseType: 'blob', context: this.context(opts) })
            .pipe(map((res: HttpResponse<Blob>) => ({ blob: res.body ?? new Blob(), fileName: fileNameOf(res.headers.get('Content-Disposition'), `${jobId}.${format}`) })));
    }

    // ── the register ────────────────────────────────────────────────────

    /** GET /v1/register/requirements: current requirements across every regulation, a page at a time. */
    registerRequirements(filters: RegisterRequirementFilters = {}, opts: PollOptions = {}): Observable<Page<RegisterRequirementRow>> {
        return this.http.get<Page<RegisterRequirementRow>>(`${this.baseUrl}/v1/register/requirements`, { params: this.params(filters), context: this.context(opts) });
    }

    /** GET /v1/register/requirements/{requirement_id}: one requirement in full, with its current activities. */
    registerRequirement(requirementId: number, opts: PollOptions = {}): Observable<RegisterRequirement> {
        return this.http.get<RegisterRequirement>(`${this.baseUrl}/v1/register/requirements/${encodeURIComponent(requirementId)}`, { context: this.context(opts) });
    }

    /** GET /v1/register/activities: current activities across every regulation, a page at a time. */
    registerActivities(filters: RegisterActivityFilters = {}, opts: PollOptions = {}): Observable<Page<RegisterActivityRow>> {
        return this.http.get<Page<RegisterActivityRow>>(`${this.baseUrl}/v1/register/activities`, { params: this.params(filters), context: this.context(opts) });
    }

    /** GET /v1/register/filters: the regulations (with counts) and values the register's filters offer. */
    registerFilters(opts: PollOptions = {}): Observable<RegisterFilterValues> {
        return this.http.get<RegisterFilterValues>(`${this.baseUrl}/v1/register/filters`, { context: this.context(opts) });
    }

    /** GET /v1/register/export: one register table as Excel, CSV or JSON under that table's filters, with the AI notice. */
    registerExport(table: ExportTable, format: ExportFormat, filters: RegisterRequirementFilters | RegisterActivityFilters = {}, opts: PollOptions = {}): Observable<ExportFile> {
        const { page, size, ...rest } = filters;
        const params = this.params({ ...rest, table, format });
        return this.http
            .get(`${this.baseUrl}/v1/register/export`, { params, observe: 'response', responseType: 'blob', context: this.context(opts) })
            .pipe(map((res: HttpResponse<Blob>) => ({ blob: res.body ?? new Blob(), fileName: fileNameOf(res.headers.get('Content-Disposition'), `register.${format}`) })));
    }

    /** GET /v1/options: the approved models a person may pick for an analysis (needs UC15.ANALYSIS:ADD). */
    modelOptions(opts: PollOptions = {}): Observable<ModelOptions> {
        return this.http.get<ModelOptions>(`${this.baseUrl}/v1/options`, { context: this.context(opts) });
    }

    // ── service ─────────────────────────────────────────────────────────

    /** GET /v1/about: prompt versions, catalogue models, storage on or off (needs SUITE.HEALTH:VIEW). */
    about(opts: PollOptions = {}): Observable<AboutResponse> {
        return this.http.get<AboutResponse>(`${this.baseUrl}/v1/about`, { context: this.context(opts) });
    }

    // ── helpers ─────────────────────────────────────────────────────────

    private job(jobId: string): string {
        return `${this.baseUrl}/v1/analyses/${encodeURIComponent(jobId)}`;
    }

    private context(opts: PollOptions): HttpContext {
        return new HttpContext().set(SUPPRESS_ERROR_TOAST, !!opts.quiet);
    }

    private idempotency(key?: string): HttpHeaders | undefined {
        return key ? new HttpHeaders({ 'Idempotency-Key': key }) : undefined;
    }

    /** Query parameters from a filter object; empty, null and undefined values are left out. */
    private params(filters: object): HttpParams {
        let params = new HttpParams();
        for (const [k, v] of Object.entries(filters)) {
            if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
        }
        return params;
    }
}

/** The file name from Content-Disposition: the UTF-8 `filename*` when present, else `filename`. */
function fileNameOf(header: string | null, fallback: string): string {
    if (!header) return fallback;
    const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
    if (utf8) {
        try {
            return decodeURIComponent(utf8[1].trim());
        } catch {
            /* fall through to the plain name */
        }
    }
    const plain = /filename="?([^";]+)"?/i.exec(header);
    return plain ? plain[1].trim() : fallback;
}
