/**
 * Shapes returned by the UC-15 service (api/app.py and api/jobs.py in the
 * uc-15-requirements-and-activities repository), reached through the suite gateway at /uc15api.
 * Field names are the API's own; nothing is renamed on the way in, so a reader can grep the
 * backend for any name used here.
 */

// ── jobs (one analysis each) ────────────────────────────────────────────────

/** queued and running are live; the rest have ended. `stopped` is a cost cap or a refused model. */
export type JobState = 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'stopped' | 'interrupted';

/** The finished result's own status: `completed_with_errors` means some steps failed (see flags). */
export type ResultStatus = 'completed' | 'completed_with_errors';

export type AnalysisKind = 'full' | 'requirements';

/** The nine steps of a full run; a requirements-only run ends after `duplicates`. */
export type StepName = 'reading' | 'extraction' | 'quotes' | 'gap check' | 'classification' | 'reviewer' | 'duplicates' | 'activities' | 'saving';

/** Where a running job is: step N of `of`, and items done of total within that step. */
export interface JobProgress {
    step: number | null;
    of: number;
    name: StepName | string;
    done: number;
    total: number;
}

/** A job as every job view returns it (JobStore.public). */
export interface Job {
    job_id: string;
    submitted_by: string | null;
    kind: AnalysisKind;
    state: JobState;
    title: string | null;
    regulator: string | null;
    reference: string | null;
    regulation_id: number | null;
    version_id: number | null;
    created_at: string;
    started_at: string | null;
    finished_at: string | null;
    cost_usd: number | null;
    model_calls: number | null;
    status: ResultStatus | null;
    error: string | null;
    /** null before the job starts. */
    progress: JobProgress | null;
    steps: StepName[];
}

export interface ArchiveMark {
    at: string;
    by: string;
}

/** One row of GET /v1/analyses: a job plus whether its result is still kept. */
export interface AnalysisRow extends Job {
    /** Only for done jobs: deleted once past the retention period. */
    result: 'available' | 'deleted' | null;
    archived: ArchiveMark | null;
    /** The finished result's counts while it is kept (UC-15 saves them with the result, B2); else null. */
    summary: ResultSummary | null;
}

/** A regulation's latest analysis, with its earlier ones (newest first) under `versions`. */
export interface AnalysisListRow extends AnalysisRow {
    versions: AnalysisRow[];
}

/** GET /v1/analyses */
export interface AnalysisListResponse {
    archived: boolean;
    analyses: AnalysisListRow[];
}

/** GET /v1/analyses/activity: the caller's analyses that ended in the last 7 days, at most 30. */
export interface ActivityResponse {
    now: string;
    ended: Pick<Job, 'job_id' | 'title' | 'state' | 'status' | 'finished_at'>[];
}

/** POST .../archive and .../restore */
export interface ArchiveResponse extends Job {
    archived: ArchiveMark | null;
}

/** POST /v1/analyses and /v1/analyses/upload (202) */
export interface StartResponse extends Job {
    /** The job view to poll, under the service's own paths (no /uc15api prefix). */
    poll: string;
    /** true when the same Idempotency-Key was sent again and the earlier job is returned. */
    repeated?: boolean;
}

/** Counts in a person's job view once it's done (the lists come from the paged reads). */
export interface ResultSummary {
    requirements: number;
    by_disposition: Partial<Record<Disposition, number>>;
    activities_needed: number;
    needs_review: number;
    flagged_sections: number;
    failed: number;
}

/** Every finished result says it was produced by AI, with which models and prompts. */
export interface Disclosure {
    ai_generated: true;
    notice: string;
    models: string[];
    prompt_versions: Record<string, string>;
    for_review: { requirements_flagged: number; sections_flagged: number; failed_steps: number };
}

/** GET /v1/analyses/{job_id}: summary and disclosure only once done. */
export interface JobView extends Job {
    summary?: ResultSummary;
    disclosure?: Disclosure;
}

// ── starting an analysis ────────────────────────────────────────────────────

export interface AnalysisSection {
    id?: string | number | null;
    reference?: string;
    text: string;
}

/** One document: text, HTML, its own sections, or a file (base64). At least one of text, sections or file. */
export interface AnalysisDocument {
    source_document: string;
    text?: string;
    html?: string | null;
    sections?: AnalysisSection[] | null;
    file_base64?: string | null;
    file_name?: string | null;
}

/** POST /v1/analyses. Unknown fields are refused (422), and so is `model`. */
export interface AnalysisRequest {
    documents: AnalysisDocument[];
    previous_documents?: AnalysisDocument[] | null;
    document_title?: string;
    regulator?: string;
    reference?: string;
    publication_date?: string;
    requirement_types?: string[] | null;
    regulation_id?: number | null;
    version_id?: number | null;
    selection?: boolean;
    reanalyse?: boolean;
    layers?: AnalysisKind;
    /** A client's own document: local models only (the job stops if none is set up). */
    client_document?: boolean;
    /** A shortlist entry from GET /v1/options (B3); left out, UC-15's configured models run. Activities follow it. */
    extractor?: string;
    /** A shortlist reviewer from another model family than the extractor. */
    reviewer?: string;
}

/** One approved model a person may pick (GET /v1/options). */
export interface ModelOption {
    model: string;
    label: string;
    /** standard: meets the default bar; assisted: finds about 85% of what the default finds; alternative. */
    tier: 'standard' | 'assisted' | 'alternative' | string;
    family: string;
    default: boolean;
    /** Only present (false) for a reviewer offered with its label flags off. */
    label_flags?: boolean;
}

/** GET /v1/options: empty lists when UC-15 offers no choice. */
export interface ModelOptions {
    extractors: ModelOption[];
    reviewers: ModelOption[];
    rules: { activities: string; reviewer: string };
}

/** The `request` part of POST /v1/analyses/upload: the JSON fields without the documents. */
export type UploadFields = Omit<AnalysisRequest, 'documents' | 'previous_documents'>;

// ── results: requirements ───────────────────────────────────────────────────

/** OBL obligation, COND conditional, REG about the regulator, DEF definition, INFO information. */
export type Disposition = 'OBL' | 'COND' | 'REG' | 'DEF' | 'INFO';

export interface SourceRef {
    source_document: string;
    source_reference: string;
}

/** One requirement as the analysis returns it. */
export interface Requirement {
    requirement_local_id: string;
    chunk_id: number | null;
    source_document: string;
    source_reference: string;
    source_refs: SourceRef[];
    title: string;
    description: string;
    requirement_type: string;
    actor: string;
    nature: string;
    condition: string;
    cross_references: string[];
    cross_reference_kinds: string[];
    disposition: Disposition;
    disposition_reason: string;
    needs_manual_review: boolean;
    /** Why it was flagged for a person's check, when it was. */
    review_reasons?: string[];
    /** Set when a check after extraction added it (the gap check or the reviewer). */
    found_by?: string;
    /** The source sentence, and whether it was found word for word in the text. */
    quote: string;
    quote_verified: boolean;
    id_sentence?: string;
    id_occurrence?: number;
    sentence_key?: string;
    language: string;
}

/** The activity columns shown beside a requirement in the paged list. */
export interface RequirementActivitySummary {
    activity_needed: boolean;
    title?: string;
    priority?: Priority | '';
}

/** One row of GET .../requirements */
export interface RequirementRow extends Requirement {
    activity: RequirementActivitySummary | null;
}

/** GET .../requirements/{local_id}: with its full activity and the section text it came from. */
export interface RequirementDetail extends Requirement {
    activity: Activity | null;
    source_text: string | null;
}

// ── results: activities ─────────────────────────────────────────────────────

export type FrequencyType = 'One-Time' | 'Recurring' | 'Event-Driven';
export type Priority = 'High' | 'Medium' | 'Low';

/** One activity decision per requirement: needed (with the activity) or not (with why_not). */
export interface Activity {
    requirement_local_id: string;
    activity_needed: boolean;
    why_not?: string;
    suggested_activity_type?: string;
    title?: string;
    description?: string;
    suggested_department?: string;
    frequency?: string;
    frequency_type?: FrequencyType | null;
    priority?: Priority | '';
    evidence_expected?: string[];
    needs_manual_review?: boolean;
    non_bank_actor_suspected?: boolean;
    /** The activity step failed for this requirement. */
    design_failed?: boolean;
}

// ── paging ──────────────────────────────────────────────────────────────────

/** Every paged read: 50 a page by default, at most 200. */
export interface Page<T> {
    total: number;
    page: number;
    size: number;
    items: T[];
}

export interface RequirementFilters {
    page?: number;
    size?: number;
    q?: string;
    disposition?: Disposition | null;
    type?: string | null;
    review?: boolean | null;
    document?: string | null;
}

export interface ActivityFilters {
    page?: number;
    size?: number;
    /** true (the default) lists needed activities; false the "no activity" decisions. */
    needed?: boolean;
    priority?: Priority | null;
    frequency_type?: FrequencyType | null;
    department?: string | null;
}

// ── the register (UC-15's own database: current rows across every regulation) ─

/** Library regulations come from UC-2's library; uploads were analysed from files. */
export type RegisterSource = 'library' | 'upload';

/** The regulation columns every register row carries. */
export interface RegisterRegulation {
    regulation_id: number;
    regulation_title: string | null;
    regulator: string | null;
    regulation_reference: string | null;
    regulation_source: RegisterSource;
}

/** A current requirement's activity headline in the register list. */
export interface RegisterActivitySummary {
    activity_id: number;
    title: string | null;
    priority: Priority | string | null;
}

/** One row of GET /v1/register/requirements. `job_id` is the caller's own latest analysis of the regulation, or null. */
export interface RegisterRequirementRow extends RegisterRegulation {
    requirement_id: number;
    title: string;
    description: string | null;
    source_reference: string | null;
    type: string | null;
    nature: string | null;
    disposition: Disposition;
    disposition_reason: string | null;
    actor: string | null;
    condition: string | null;
    review_reasons: string[];
    needs_review: boolean;
    found_by: string | null;
    introduced_in_version_id: number;
    publication_date: string | null;
    activity: RegisterActivitySummary | null;
    activity_count: number;
    job_id: string | null;
}

/** An activity as the register keeps it (only needed activities are saved). `evidence_expected` is one text, joined by "; ". */
export interface RegisterActivity {
    activity_id: number;
    title: string | null;
    description: string | null;
    frequency: string | null;
    frequency_type: FrequencyType | null;
    priority: Priority | string | null;
    evidence_expected: string | null;
    suggested_activity_type: string | null;
    suggested_department: string | null;
    review_reasons: string[];
    needs_review: boolean;
}

/** GET /v1/register/requirements/{requirement_id}: any span, latest first; `current` false once superseded. */
export interface RegisterRequirement extends Omit<RegisterRequirementRow, 'activity' | 'activity_count'> {
    source_refs: SourceRef[];
    cross_references: string[];
    created_on: string | null;
    updated_on: string | null;
    current: boolean;
    superseded_in_version_id: number | null;
    activities: RegisterActivity[];
}

/** One row of GET /v1/register/activities. */
export interface RegisterActivityRow extends RegisterActivity, RegisterRegulation {
    requirement_id: number;
    requirement_title: string;
    disposition: Disposition;
    job_id: string | null;
}

/** A regulation in the register, with its current counts. */
export interface RegisterRegulationCount {
    regulation_id: number;
    title: string | null;
    regulator: string | null;
    reference: string | null;
    source: RegisterSource;
    requirements: number;
    activities: number;
}

/** GET /v1/register/filters: the values present in the current register. */
export interface RegisterFilterValues {
    regulations: RegisterRegulationCount[];
    regulators: string[];
    types: string[];
    dispositions: Disposition[];
    natures: string[];
    priorities: string[];
    frequency_types: FrequencyType[];
    departments: string[];
}

export interface RegisterRequirementFilters {
    page?: number;
    size?: number;
    regulation_id?: number | null;
    regulator?: string | null;
    source?: RegisterSource | null;
    type?: string | null;
    disposition?: Disposition | null;
    nature?: string | null;
    review?: boolean | null;
    q?: string | null;
}

export interface RegisterActivityFilters {
    page?: number;
    size?: number;
    regulation_id?: number | null;
    regulator?: string | null;
    source?: RegisterSource | null;
    priority?: string | null;
    frequency_type?: FrequencyType | null;
    department?: string | null;
    q?: string | null;
}

// ── results: flags and sections ─────────────────────────────────────────────

/** A step that failed for one section (or one requirement). */
export interface FailedStep {
    section: number | string | null;
    reference: string;
    document: string;
    step: 'extraction' | 'classification' | 'duplicate_check' | 'activity_design' | 'save' | string;
    reason: string;
    attempts: number;
    requirement?: string;
}

/** A section flagged for a person's check, and why. */
export interface FlaggedSection {
    section: number | null;
    reference: string;
    document: string;
    check: 'injection_phrase' | 'request_to_reader' | 'uncovered_directives' | 'hidden_characters' | string;
    detail: string;
    directive_sentences?: number;
    uncovered?: number;
}

/** Whether the input was treated as part of a regulation (nothing outside it is retired). */
export interface SelectionInfo {
    explicit: boolean;
    detected: boolean;
    treated_as_selection: boolean;
    coverage?: number;
    basis?: string;
    known?: number;
}

/** The gap check: "shall/must" sentences that gave no requirement, asked about again. */
export interface GapCheck {
    sections: number;
    asked: number;
    added: number;
    rejected: number;
    not_requirement: unknown[];
    already_found: unknown[];
    unanswered: number;
    failed_sections: unknown[];
}

/** A label the reviewer model disagreed with. */
export interface ReviewLabel {
    section: number;
    reference: string;
    requirement: string;
    reason: string;
    disposition: Record<string, unknown>;
}

/** The reviewer model, from another family, reading every section. */
export interface ReviewSummary {
    sections: number;
    shown: number;
    added: number;
    already_found: number;
    rejected: number;
    not_requirement: unknown[];
    label: ReviewLabel[];
    failed_sections: unknown[];
}

/** GET .../flags */
export interface FlagsResponse {
    flagged_sections: FlaggedSection[] | null;
    failed: FailedStep[] | null;
    selection: SelectionInfo | null;
    gap_check: GapCheck | null;
    review: ReviewSummary | null;
}

/** How each section compared with the earlier version, and whether it was analysed. */
export interface SectionStatus {
    document: string;
    reference: string;
    status: string;
    analysed: boolean;
}

/** How each document was read and split. */
export interface ReadingReport {
    document: string;
    source: string;
    sections: number;
    headed: number;
    largest: number;
    noise: Record<string, unknown>;
    confidence: number | null;
    review: boolean;
    fallback: string;
    cleaning: Record<string, unknown>;
    footnotes: number;
    chunks: number;
}

/** GET .../sections */
export interface SectionsResponse {
    sections: SectionStatus[] | null;
    reading: ReadingReport[] | null;
}

// ── export and service ──────────────────────────────────────────────────────

export type ExportFormat = 'xlsx' | 'csv' | 'json';
export type ExportTable = 'requirements' | 'activities';

/** A downloaded file: its bytes and the name UC-15 gave it. */
export interface ExportFile {
    blob: Blob;
    fileName: string;
}

/** GET /v1/about (Service Health; needs SUITE.HEALTH:VIEW). */
export interface AboutResponse {
    service: 'uc15';
    api_version: string;
    prompt_versions: Record<string, string>;
    models: string[];
    default_model: string;
    storage: boolean;
}

// ── errors ──────────────────────────────────────────────────────────────────

/** UC-15's own error body; `problems` only on 422 (invalid request). */
export interface Uc15ErrorBody {
    error: string;
    request_id?: string | null;
    problems?: { where: string; problem: string }[];
}
