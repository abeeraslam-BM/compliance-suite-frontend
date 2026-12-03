export type DocStatus = 'draft' | 'published' | 'superseded';
export type Visibility = 'all' | 'dept' | 'restricted';
export type ClauseReview = 'pending' | 'accepted' | 'dropped';

export interface DetectedField {
    value: string | null;
    raw: string | null;
    source: string | null;
    confirm?: boolean; // type only: nothing on the types list matched, the default was used
    detected_as?: string | null; // type only: what the file said before it was matched to the list
}

export interface DocumentTypes {
    types: string[];
    default: string;
}

/** What the upload screen is filled with for a document a policy refers to. */
export interface UploadHint {
    title: string;
    doc_type: string;
}

/** A policy clause near a gap sends the reader to another document for details (D106). */
export interface ManualNote {
    reference_id: number;
    title: string;
    kind: string | null;
    about: string | null;
    referred_by: string;
    uploaded: boolean;
    note: string | null;
    recheck: { now: string; confidence: string | null; reason: string | null; document_id: number } | null;
    upload: UploadHint | null;
}

/** "Mentioned but not uploaded" on a check's results. */
export interface MissingDocument {
    title: string;
    kind: string | null;
    referred_by: string[];
    duties: number;
    upload: UploadHint;
}

export type DetectedKey = 'title' | 'code' | 'type' | 'version' | 'owner' | 'department' | 'approved_by' | 'approval_date' | 'effective' | 'review' | 'status';

export interface DocDetails {
    title: string | null;
    code: string | null;
    doc_type: string | null;
    version: string | null;
    owner: string | null;
    department: string | null;
    approved_by: string | null;
    approval_date: string | null;
    effective_date: string | null;
    review_date: string | null;
    doc_status: string | null;
    visibility: Visibility;
}

export interface LibraryDoc extends DocDetails {
    document_id: number;
    file_name: string;
    file_type: 'docx' | 'pdf';
    uploaded_at: string;
    status: DocStatus;
    detected?: Record<DetectedKey, DetectedField> | null;
    clause_count?: number;
}

export interface ClauseItem {
    key: string;
    label: string;
    text: string;
    html: string;
    children: ClauseItem[];
}

export interface CellStyle {
    bg?: string;
    color?: string;
    rowspan?: number;
    colspan?: number;
}

export type ClauseContent =
    | { type: 'paragraph'; text: string; html: string }
    | { type: 'items'; items: ClauseItem[] }
    | { type: 'table'; text: string; header_html: string[] | null; rows_html: string[][]; header_styles?: CellStyle[]; styles?: CellStyle[][] }
    | { type: 'image'; file: string; url: string; hidden?: boolean };

export interface Clause {
    clause_id: number;
    seq: number;
    level: number;
    number: string | null;
    heading: string | null;
    plain_text: string;
    content: ClauseContent[];
    review_status: ClauseReview;
    change: 'same' | 'new' | null;
    can_unsplit: boolean;
    children: Clause[];
}

export interface CheckIssue {
    severity: 'error' | 'warning';
    clause: string;
    message: string;
}

export interface DocDetail {
    document: LibraryDoc;
    clause_count: number;
    clauses: Clause[];
    prior: { document_id: number; title: string | null; version: string | null } | null;
    check?: { status: 'pass' | 'fail'; issues: CheckIssue[]; instruction_like?: { where: string; sentence: string; score: number }[] };
}

export interface ClauseUpdate {
    heading?: string;
    paragraphs?: Record<number, string>;
    review_status?: ClauseReview;
}

export interface PublishResult {
    document: LibraryDoc;
    superseded: number[];
    published_clauses: number;
    carried: number;
}

export interface PageRegion {
    page: number;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

export interface ClauseLocation {
    page: number | null;
    regions: PageRegion[];
}

export interface PageInfo {
    count: number;
    clause_pages: Record<string, number>;
}

export interface RestoreDuty {
    text: string;
    was: string;
    now: string;
}

export interface RestorePreview {
    document_id: number;
    version: string | null;
    replaces: { document_id: number; version: string | null };
    compared: boolean;
    problems_return: RestoreDuty[];
    problems_go: RestoreDuty[];
    no_change: number;
    not_judged: number;
    clauses: { come_back: unknown[]; go_away: unknown[]; edited: number };
}

export interface AskSource {
    clause_id: number;
    document_id: number;
    title: string | null;
    code: string | null;
    version: string | null;
    number: string | null;
    heading: string | null;
    text: string;
    quote_in_text: string | null;
}

export interface AskResult {
    conversation_id: string;
    turn: number;
    status: 'answered' | 'partial' | 'not_covered';
    question: string;
    answer: string;
    sources: AskSource[];
    model: string;
    searched: number;
    /** Asked before with the same clauses: this is the earlier answer, in its own conversation. */
    repeated?: boolean;
}

export interface MappedDuty {
    duty: number;
    external_id: string | null;
    text: string;
    verdict: string | null;
    role: string;
    quote: string | null;
    regulation: string | null;
    kind: 'regulation' | 'policy';
    check_id: string;
    checked_at: string;
}

export interface MappedClause {
    clause_id: number;
    number: string | null;
    heading: string | null;
    text: string | null;
    duties: MappedDuty[];
}

export interface DocumentDuties {
    regulations: string[];
    clauses: MappedClause[];
}

/** D108: one document as the flow screens see it (GET /overview/documents). The stage is derived on the screen. */
export interface DocOverview {
    document_id: number;
    title: string | null;
    code: string | null;
    version: string | null;
    doc_type: string | null;
    department: string | null;
    owner: string | null;
    status: DocStatus;
    review_date: string | null;
    uploaded_at: string | null;
    versions: number;
    checks: number;
    open: number;
    open_p1: number;
    accepted: number;
    overridden: number;
    last_check: { check_id: string; kind: 'regulation' | 'policy'; title: string; at: string | null } | null;
    running: { check_id: string; kind: 'regulation' | 'policy'; title: string; status: string; step: number | null; done: number; total: number } | null;
}

/** D108: a document's Compliance tab (GET /documents/{id}/compliance). */
export interface ComplianceRow {
    check_id: string;
    kind: 'regulation' | 'policy';
    title: string;
    regulator?: string;
    at?: string | null;
    open?: number;
    accepted?: number;
    status?: string;
}

export interface DocCompliance {
    document_id: number;
    referred_by: { document_id: number; title: string; about: string | null }[];
    regulations: ComplianceRow[];
    policy_check: ComplianceRow | null;
    not_checked: { title: string; regulator: string }[];
}

/** D106 references of one document (GET /documents/{id}/references). */
export interface DocReference {
    reference_id?: number;
    referenced_title?: string;
    title?: string;
    kind: string | null;
    about: string | null;
    uploaded: boolean;
    matched_document_id?: number | null;
}

/** D108: regulators to offer after publishing (GET /documents/{id}/check-suggestions). */
export interface CheckSuggestions {
    saved_scope: { country: string; regulators: string[] } | null;
    suggested: string[];
    countries: { country: string; regulators: { code: string; name: string }[] }[];
    department: string | null;
}

/** 1.40: one of the asker's past Ask conversations. */
export interface AskConversation {
    conversation_id: string;
    title: string;
    turns: number;
    last_at: string | null;
}
