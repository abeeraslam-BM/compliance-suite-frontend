/**
 * Shapes returned by the UC-02 crawler API (apis/pipeline_api.py and apis/run_results_api.py in
 * the UC-2-Regulatory-Compliance-Library repository). Field names are the API's own; nothing is
 * renamed on the way in, so a reader can grep the backend for any name used here.
 */

// ── health ──────────────────────────────────────────────────────────────────

export interface HealthResponse {
    success: boolean;
    status: 'healthy' | 'unhealthy';
    database: 'connected' | 'disconnected';
    error?: string;
    timestamp: string;
}

// ── regulators and jobs (GET/POST /trigger/regulators) ──────────────────────

export type RegulatorStatus = 'active' | 'blocked' | 'unwired';

export interface RegulatorEntry {
    display: string;
    status: RegulatorStatus;
    job: string | null;
    snapshot?: unknown;
}

export interface RegulatorsResponse {
    regulators: Record<string, RegulatorEntry>;
}

export type JobRunState = 'never_started' | 'running' | 'finished' | 'failed';

export interface JobState {
    state: JobRunState;
    started_at?: string;
    finished_at?: string;
    regulators?: string[];
    result?: unknown;
    error?: string;
    job?: string;
}

export interface RegulatorStatusResponse {
    jobs: Record<string, JobState>;
    note: string;
}

export interface TriggerOutcome {
    status: 'triggered' | 'unknown_regulator' | 'blocked' | 'unwired';
    regulator?: string;
    display?: string;
    job?: string;
    state?: 'started' | 'already_running';
    started_at?: string;
    reason?: string;
    available?: string[];
}

export interface TriggerResponse {
    requested: Record<string, TriggerOutcome>;
    jobs: Record<string, { state: 'started' | 'already_running'; started_at?: string; regulators: string[] }>;
    poll: string;
}

// ── categories (folder tree) ────────────────────────────────────────────────

export interface Category {
    compliancecategory_id: number;
    title: string;
    parentid: number | null;
    type: string | null;
    has_regulations: boolean;
    regulation_count: number;
    /** CHG-032: whether the category has child categories, and how many. Absent from an API copy older than it. */
    has_children?: boolean;
    child_count?: number;
    /** CHG-032: 'folder' (type F), 'document' (type R with no children), 'both' (a page that is also a folder). */
    kind?: 'folder' | 'document' | 'both';
    children?: Category[];
}

export interface CategoryListResponse {
    success: boolean;
    lang: string;
    data: Category[];
    total?: number;
}

// ── regulations ─────────────────────────────────────────────────────────────

export interface Regulation {
    /** The row's place in the ordered page (GET /regulations groups the page by country, which loses the order). */
    position?: number;
    id: number;
    ref_key: string | null;
    regulator: string;
    source_system: string | null;
    category: string | null;
    title: string;
    document_url: string | null;
    document_html?: string | null;
    published_date: string | null;
    reference_no: string | null;
    department: string | null;
    doc_path: string | string[] | null;
    year: string | number | null;
    source_page_url: string | null;
    extra_meta?: unknown;
    created_at: string | null;
    updated_at: string | null;
    status?: string | null;
    compliancecategory_id: number | null;
    category_title?: string | null;
    category_parent_id?: number | null;
    category_type?: string | null;
}

export interface RegulationsByCategoryResponse {
    success: boolean;
    category_id: number;
    total: number;
    data: Regulation[];
}

export interface RegulationsPagination {
    total: number;
    limit: number | null;
    offset: number;
    has_more: boolean;
    current_page: number;
    total_pages: number;
}

/** Sort keys GET /regulations accepts; they are the rule list's sortable columns. */
export type RegulationsSort = 'created_at' | 'published_date' | 'title' | 'regulator' | 'reference_no' | 'category_title';

/** Query of GET /regulations: filters, paging, and the search / date range / sort the API applies across every row. */
export interface RegulationsQuery {
    country?: string | null;
    regulators?: string[];
    limit?: number;
    offset?: number;
    q?: string | null;
    /** ISO dates (YYYY-MM-DD), inclusive. */
    publishedFrom?: string | null;
    publishedTo?: string | null;
    sort?: RegulationsSort | null;
    order?: 'asc' | 'desc';
}

export interface RegulationsResponse {
    success: boolean;
    lang: string;
    filters: { regulator: string[] | null; country: string | null };
    /** Grouped by country name; "Unlisted" for a regulator missing from config/countries.yml. */
    data: Record<string, { total: number; regulations: Regulation[] }>;
    pagination: RegulationsPagination;
}

export interface RegulationCategoryInfo {
    id: number | null;
    title: string | null;
    parent_id: number | null;
    type: string | null;
}

export interface RegulationDetail extends Omit<Regulation, 'compliancecategory_id'> {
    category_info: RegulationCategoryInfo;
}

export interface RegulationDetailResponse {
    success: boolean;
    lang: string;
    data: RegulationDetail;
}

export interface RegulationVersion {
    version_id: number;
    regulation_id: number;
    regulator: string;
    updated_date: string | null;
    created_at: string;
    change_summary: string | null;
    status: string | null;
    content_text?: string | null;
    content_html?: string | null;
    content_text_length?: number;
    content_html_length?: number;
}

export interface VersionsResponse {
    success: boolean;
    regulation_id: number;
    ref_key: string | null;
    title: string;
    regulator: string;
    include_details: boolean;
    total_versions: number;
    versions: RegulationVersion[];
    note: string | null;
}

// ── runs and changes (review queue) ─────────────────────────────────────────

export type ChangeType = 'new' | 'modified' | 'deleted';
export type Decision = 'pending' | 'accepted' | 'rejected';
export type AlertLevel = 'none' | 'info' | 'warning' | 'critical';

export interface RunAlert {
    level: string;
    code: string;
    message: string;
}

export interface RunChangeCounts {
    total: number;
    pending: number;
}

export interface Run {
    run_id: number;
    job: string;
    regulators: string[];
    state: 'finished' | 'failed' | string;
    started_at: string | null;
    finished_at: string | null;
    seconds: number | null;
    error: string | null;
    alert_level: AlertLevel;
    alerts: RunAlert[];
    changes?: Record<ChangeType, RunChangeCounts> | null;
}

/** Changes still awaiting a decision over every run the listing's filters match, whatever the page (CHG-037). */
export interface PendingTotals {
    new: number;
    modified: number;
    deleted: number;
    /** How many of those runs hold at least one. */
    runs: number;
}

export interface RunsResponse {
    total: number;
    limit: number;
    offset: number;
    runs: Run[];
    /** Absent from an API copy older than CHG-037; then the page's runs are summed instead. */
    pending?: PendingTotals;
}

export interface RunChange {
    change_id: number;
    /** Set by the queue when changes of several syncs are shown together: the sync the change belongs to. */
    run_id?: number;
    run_finished_at?: string | null;
    type: ChangeType;
    regulation_id: number | null;
    version_id: number | null;
    previous_version_id: number | null;
    title: string | null;
    regulator: string | null;
    source_system: string | null;
    document_url: string | null;
    published_date: string | null;
    detail: Record<string, unknown>;
    decision: Decision;
    reviewed_by: string | null;
    reviewed_at: string | null;
    note: string | null;
    review_status: string | null;
    updated_at?: string | null;
}

export interface RunChangesResponse {
    run_id: number;
    total: number;
    limit: number;
    offset: number;
    changes: RunChange[];
}

/** One detector hit the injection guard recorded (CHG-008): where, what matched, and the text around it. */
export interface GuardHit {
    source: string;
    pattern: string;
    match: string;
    context: string;
}

/** The guard's record on a held row: why it was held, the hits, the mode it ran in and when. */
export interface GuardRecord {
    reasons: string[];
    hits: GuardHit[];
    hidden?: unknown;
    sources_scanned?: unknown;
    mode: string;
    at: string | null;
    released?: unknown;
}

/** GET /regulations/{id}/review: is the row held by the guard, its record, and the change whose decision releases it. */
export interface RegulationReview {
    held: boolean;
    guard: GuardRecord | null;
    pending_change: RunChange | null;
}

export interface DecisionBody {
    decision: 'accepted' | 'rejected';
    reviewed_by: string;
    note?: string | null;
}

export interface DecisionResult {
    change_id: number;
    type?: ChangeType;
    regulation_id?: number | null;
    decision: string;
    applied: string;
}

export interface BulkDecisionResult {
    run_id: number;
    decided: number;
    failed: { change_id: number; status: number; error: string }[];
    results: DecisionResult[];
}

// ── alerts, staleness, pipeline status, monitor jobs ────────────────────────

/** One run in GET /alerts: a finished run whose checks raised a warning or a critical alert. */
export interface AlertRun {
    run_id: number;
    job: string;
    regulators: string[];
    state: string;
    finished_at: string | null;
    level: 'warning' | 'critical' | string;
    alerts: RunAlert[];
}

export interface AlertsResponse {
    count: number;
    alerts: AlertRun[];
}

/** One regulator in GET /monitoring/staleness whose newest record is older than its limit. */
export interface StaleRegulator {
    regulator: string;
    limit_days: number;
    last_update: string | null;
    days_since: number | null;
}

export interface StalenessResponse {
    checked_at: string;
    stale_count: number;
    stale: StaleRegulator[];
}

/** GET /status/full: the legacy full-pipeline state per regulator (SBP, SECP, SAMA). */
export interface PipelineStatusResponse {
    pipeline_status: Record<string, string>;
    timestamp: string;
}

/** GET /trigger/monitor: every monitor job the API can run, with the in-memory state of each. */
export interface MonitorJobsResponse {
    jobs: string[];
    state: Record<string, JobState>;
    note: string;
}

/** POST /trigger/monitor/{job}: 202 with the job's new state. */
export interface MonitorTriggerResponse {
    job: string;
    state: 'started' | 'already_running';
    started_at?: string;
    poll?: string;
}

// ── add, edit, upload, version activation ───────────────────────────────────

/** POST /regulations/add: a record typed in by hand (source_system defaults to MANUAL). */
export interface AddRegulationBody {
    title: string;
    regulator: string;
    source_system?: string | null;
    category?: string | null;
    compliancecategory_id?: number | null;
    reference_no?: string | null;
    department?: string | null;
    published_date?: string | null;
    year?: number | null;
    document_url?: string | null;
    source_page_url?: string | null;
    document_html?: string | null;
    document_text?: string | null;
    status?: string | null;
}

export interface AddRegulationResponse {
    success: boolean;
    regulation_id: number;
    message?: string;
    duplicate?: boolean;
}

/** PUT /regulations/{id}: only the fields present are changed. */
export type UpdateRegulationBody = Partial<Omit<AddRegulationBody, 'regulator'>>;

export interface UpdateRegulationResponse {
    success: boolean;
    regulation_id: number;
    updated?: string[];
    message?: string;
}

/** POST /upload-regulation (multipart): the file plus the fields the form sends. */
export interface UploadRegulationFields {
    regulator: string;
    source_system?: string | null;
    category?: string | null;
    compliancecategory_id?: number | null;
    document_url?: string | null;
}

export interface UploadRegulationResponse {
    success: boolean;
    regulation_id: number;
    title?: string;
    pipeline?: string;
    next_step?: string;
    message?: string;
}

export interface ActiveVersionResponse {
    success: boolean;
    regulation_id: number;
    ref_key: string | null;
    regulator: string;
    has_versioning: boolean;
    active_version: (RegulationVersion & { content_hash?: string }) | null;
}

export interface VersionStatusResponse {
    success: boolean;
    regulation_id: number;
    version_id: number;
    status: 'active' | 'inactive';
}

// ── scheduler and metrics ───────────────────────────────────────────────────

export interface SchedulerJob {
    job: string;
    enabled: boolean;
    trigger: string | null;
    schedule: Record<string, unknown> | null;
    /** CHG-034: 'app' when the schedule was set from this page, 'config' when it is the crawler's shipped one; CHG-038: 'scope' when the job is off because its regulator is out of the installation's scope. */
    source?: 'app' | 'config' | 'scope';
    next_run: string | null;
    mapped_to_a_function: boolean;
    last_run: { run_id: number; state: string; finished_at: string | null; alert_level: string | null } | null;
    config_error: string | null;
}

export interface SchedulerJobsResponse {
    timezone: string;
    execution_mode: string;
    note: string;
    jobs: SchedulerJob[];
}

/** PUT /scheduler/jobs/{job} (CHG-034): set one job's schedule; weekday is mon..sun. */
export interface ScheduleSetRequest {
    mode: 'daily' | 'weekly' | 'off' | 'default';
    hour?: number;
    minute?: number;
    weekday?: string;
}

export interface ScheduleSetResponse {
    job: string;
    enabled: boolean;
    trigger: string | null;
    schedule: Record<string, unknown> | null;
    source: 'app' | 'config';
    next_run: string | null;
    config_error: string | null;
    timezone: string;
    note: string;
}

export interface MetricsResponse {
    generated_at: string;
    api: unknown;
    jobs: Record<string, { runs: number; failed: number; avg_seconds: number | null; last_finished_at: string | null }>;
    pending_review: Record<ChangeType, number>;
    database: unknown;
}

// ── front-end only ──────────────────────────────────────────────────────────

/**
 * One node of the library tree: a folder (country, regulator or category) or a regulation.
 * The crawler files each document in a category of its own (`type` "R", one row attached), so
 * a folder of `type` "R" is shown as a document, not as a folder: `leaf` is true for those.
 */
export interface LibraryNode {
    /** "C<category id>" for a folder, "R<regulation id>" for a regulation. */
    id: string;
    kind: 'folder' | 'regulation';
    title: string;
    categoryId?: number;
    regulationId?: number;
    /** Category type as stored: "F" folder, "R" document holder. */
    type?: string | null;
    /** True for a document-holder category (type "R"): listed as a regulation, never as a folder. */
    leaf?: boolean;
    /** CHG-032: the category has child categories (undefined when the API did not say). */
    hasChildren?: boolean;
    /** Regulations directly attached to this folder (not the subtree). */
    count?: number;
    /** 0 = country, 1 = regulator, 2+ = the regulator's own categories. */
    depth: number;
    /** Root to this node, inclusive. */
    path: LibraryNode[];
    regulation?: Regulation;
}

export type ScheduleMode = 'manual' | 'daily' | 'weekly';

export interface SyncSchedule {
    mode: ScheduleMode;
    /** "HH:MM", 24-hour. */
    time: string;
    /** 0 = Monday ... 6 = Sunday; weekly only. */
    weekday: number;
}

/** CHG-038: the installation's scope as the crawler API stores it (GET/PUT/DELETE /sync/scope). */
export interface SyncScopeRecord {
    /** False when no scope has been saved: every regulator is followed. */
    set: boolean;
    country: string | null;
    regulators: string[];
    keys: string[];
    /** Scheduler jobs the scope leaves unscheduled. */
    jobs_out_of_scope: string[];
    set_by: string | null;
    set_at: string | null;
    note?: string;
    cleared?: boolean;
}

export interface ScopeSetRequest {
    country: string | null;
    regulators: string[];
}

/** What the Sync Configuration screen keeps in the browser: the connection test and the schedule form, plus a copy of the scope as a fallback when the API's scope route is not reachable (see SyncScopeService). */
export interface SyncScope {
    country: string | null;
    /** Regulator display names exactly as the catalogue lists them. */
    regulators: string[];
    schedule: SyncSchedule;
    savedAt: string | null;
    lastTest: { ok: boolean; at: string; message: string } | null;
}
