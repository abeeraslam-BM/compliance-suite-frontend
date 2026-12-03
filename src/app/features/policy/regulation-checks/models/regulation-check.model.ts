import { ManualNote } from '../../models/library.model';

export type CheckStatus = 'queued' | 'running' | 'waiting' | 'completed' | 'completed_with_errors' | 'failed';
export type FindingKind = 'conflict' | 'gap' | 'partial' | 'stricter' | 'no_longer_required';
export type Tab = 'fix' | 'covered' | 'out_of_scope' | 'changes' | 'retire';

export interface CheckCounts {
    to_fix: number;
    p1: number;
    covered: number;
    out_of_scope: number;
    manual: number;
    no_longer_required?: number;
    requirements?: { all: number; duties: number; information: number; merged: number; verdicts: Record<string, number> };
}

export interface CheckReferences {
    references: { to: string; kind: 'repeals' | 'amends' | 'extends' | 'refers'; duties: number; regulation: { check_id: string; title: string } | null }[];
    replaced_by: { check_id: string; title: string; name_used: string }[];
}

export interface RegulationCheck {
    check_id: string;
    /** The policies the check read: documents picked one by one, or departments / types named. */
    origin?: CheckOrigin | null; // D127: from the regulatory library
    checked_against?: { documents: { document_id: number; title: string; version: string | null; status: string }[]; departments: string[]; doc_types: string[] };
    /** The regulation file(s) it was started with: GET /checks/{id}/source?index= opens one. */
    files?: { index: number; name: string; format: string }[];
    title: string;
    regulator: string;
    source: string;
    status: CheckStatus;
    step: number;
    steps: string[];
    progress: { done: number | null; total: number | null };
    effective_date: string | null;
    issued_on: string | null;
    scope: { departments?: string[]; documents?: number[]; doc_types?: string[] };
    error: string | null;
    created_at: string;
    finished_at: string | null;
    counts: CheckCounts;
    version?: { number: number; previous_check_id: string | null; previous_created_at: string | null };
    /** Every version of this regulation, newest first (D78). */
    versions?: VersionRow[];
    archived?: { at: string; by: string | null } | null;
    /** 2.11: the model service can't be reached; continues by itself at next_try_at (UTC). */
    waiting?: { next_try_at: string | null; since: string | null } | null;
}

export interface VersionRow {
    check_id: string;
    version: number;
    status: CheckStatus;
    created_at: string;
    to_fix: number;
    covered: number;
    archived: boolean;
}

/** A regulation checked before, latest version: the picker for a new version (D61). */
export interface RegulationSummary {
    check_id: string;
    title: string;
    regulator: string;
    version: number;
    status: string;
    created_at: string;
    effective_date: string | null;
    scope: { departments?: string[]; documents?: number[]; doc_types?: string[] };
    source: string;
}

export interface VersionChange {
    requirement_id: number;
    change: 'new' | 'changed' | 'removed';
    text: string;
    previous_text: string | null;
    verdict: string | null;
    reference: string | null;
    linked_before: { document: string; section: string | null; role: string }[] | null;
}

/** A clause only rules removed in this version needed (D72). */
export interface RetireRow {
    finding_id: string;
    document: string;
    section: string | null;
    text: string;
    reason: string;
    owner: string | null;
    owner_assigned: boolean;
    decision: 'accept' | 'edit' | 'override' | null;
    pick: string | null;
}

export interface Changes {
    counts: { new: number; changed: number; removed: number; unchanged: number };
    items: VersionChange[];
}

export interface Where {
    document: string;
    section: string | null;
    change: string;
}

export interface FindingRow {
    finding_id: string;
    priority: string | null;
    severity: string | null;
    kind: FindingKind;
    type: string;
    /** A12: the kind of document the fix goes in (policy, procedure, tor ...). */
    doc_type?: string;
    problem: string;
    requirements: number;
    where: Where;
    owner: string | null;
    owner_assigned: boolean;
    due_date: string | null;
    suggestion_status: string;
    needs_review: boolean;
    scope_note?: string | null;
    version_change?: 'new' | 'changed' | 'relaxed' | null;
    decision?: 'accept' | 'edit' | 'override' | null;
}

export interface Proof {
    document: string;
    section: string | null;
    quote: string | null;
}

export interface RegulationArticle {
    article_id: number;
    seq: number;
    reference: string | null;
    label: string | null;
    pages: [number, number] | null;
    language: string | null;
    text: string;
}

export interface RequirementRow {
    requirement_id: number;
    text: string;
    quote: string | null;
    reference: string | null;
    reason: string | null;
    confidence: string | null;
    proof: Proof[];
}

export interface ItemsPage<T> {
    tab: Tab;
    total: number;
    page: number;
    size: number;
    options: { priority?: string[]; owner?: string[]; kind?: FindingKind[]; scope_note?: number };
    items: T[];
}

export interface Place extends Where {
    finding_id: string;
    this: boolean;
    suggested_text: string | null;
    suggestion_status: string;
    ticked: boolean;
}

/** D82: one place this fix can go, this finding's own first. */
export interface WhereOption extends Where {
    location_id: number;
    finding_id: string | null;
    this: boolean;
    suggested: boolean;
    confidence: string | null;
    doc_type: string | null;
    /** Only some of this finding's requirements share it ('R1' …); null = all. */
    for: string[] | null;
    new_document: { title: string; doc_type: string; department: string | null; why: string | null } | null;
    preview: { path: string | null; text: string } | null;
}

/** D82: the owner moved this fix to another place. */
export interface Moved {
    location_id: number;
    from_location_id: number;
    note?: string;
    by: string;
    at: string;
    place: WhereOption | null;
}

/** The owner's decision in force on a finding (D63). */
export interface Decision {
    kind: 'accept' | 'edit' | 'override';
    result: { text?: string; pick?: string; pick_label?: string; note?: string; places?: string[] };
    by: string;
    at: string;
}

export interface FeedbackOptions {
    picks: { value: string; label: string }[];
    reason_required: boolean;
}

export interface FindingDetail {
    finding_id: string;
    check: { check_id: string; title: string; regulator: string };
    kind: FindingKind;
    type: string;
    nature: string;
    priority: string | null;
    priority_reason: string | null;
    severity: string | null;
    severity_reason: string | null;
    due_date: string | null;
    due_date_source: string | null;
    regulation_due_date: string | null;
    owner: string | null;
    owner_assigned: boolean;
    confidence: string | null;
    place_confidence: string | null;
    needs_review: boolean;
    review_reason: string | null;
    where: Where;
    requirements: { requirement_id: number; text: string; quote: string | null; reference: string | null; verdict: string | null; confidence: string | null; reason: string | null }[];
    scope_note?: string | null;
    manual_notes?: ManualNote[]; // D106, only while document types are on
    current_text: string | null;
    anchor_text: string | null;
    suggested_text: string | null;
    suggestion_status: string;
    actor_note: string | null;
    reason: string | null;
    clarification_question: string | null;
    if_not_addressed: string | null;
    if_applied: string | null;
    places: Place[];
    where_options: WhereOption[];
    moved: Moved | null;
    evidence: { kind: string; reference: string | null; quote: string | null; document?: string; section?: string | null }[];
    history: { kind: string; documents: unknown; result: unknown; by: string; at: string }[];
    decision: Decision | null;
    part?: 'steps' | 'rule' | null; // D125: set on a linked finding
    parent_finding_id?: string | null;
    already?: { part: 'steps' | 'rule'; where: string; quote: string } | null;
    linked?: LinkedFinding[];
}

/** D125: the procedure steps for a policy fix, or the policy rule above a procedure fix. */
export interface LinkedFinding {
    finding_id: string;
    part: 'steps' | 'rule';
    type: string;
    current_text: string | null;
    suggested_text: string | null;
    suggestion_status: string;
    owner: string | null;
    owner_assigned: boolean;
    confidence: string | null;
    new_document: { title: string; doc_type: string; department?: string | null; purpose?: string | null } | null;
    where: Where;
    decision: Decision | null;
}

/** D127: a country or regulator at the top of the regulatory library. */
export interface LibraryRoot {
    id: string;
    title: string;
    parent_id: string | null;
    kind: 'country' | 'regulator';
    regulations: number | null;
}

/** D127: what a library folder holds: sub-folders and regulations (ready = text and accepted obligations). */
export interface LibraryItem {
    type: 'folder' | 'regulation';
    id: string | number;
    key: string | null;
    title: string;
    regulations?: number | null;
    obligations?: number;
    has_text?: boolean;
    ready?: boolean;
    summary?: string | null;
}

/** D127: a regulation new or changed in the regulatory library since it was last checked. */
export interface Uc2InboxItem {
    inbox_id: number;
    rule_id: number | null;
    title: string;
    regulator: string | null;
    change: 'new' | 'changed';
    /** D127: versions are the library's. library_version = the version the library now holds; replaces = the
     *  regulation (external id) this one replaces. Older rows may still carry text / added / removed / edited. */
    what_changed: {
        library_version?: LibraryVersion | null;
        replaces?: string;
        text?: boolean;
        added?: string[];
        removed?: string[];
        edited?: string[];
    } | null;
    obligations: number | null;
    found_at: string;
    last_check: string | null;
    version: number;
    documents: number[] | null;
}

/** D127: where a check's regulation and obligations came from (the regulatory library). */
export interface LibraryVersion {
    version_id: number | null;
    regulator_date: string | null;
    status: string | null;
    summary: string | null;
}

export interface CheckOrigin {
    system: string;
    key: string | null;
    url: string | null;
    rule_id: string;
    obligations: number;
    country: string | null;
    regulator: string | null;
    /** A7: files the library listed that were not read (spreadsheets, downloads that failed, a whole parent document). */
    not_read?: { name: string | null; url: string | null; reason: string }[];
    /** D127: the library's versions, read live; null when the library can't be read. */
    library?: {
        checked_version: number | null;
        held_now: LibraryVersion | null;
        library_moved: boolean;
        newer_at_regulator: LibraryVersion[];
    } | null;
}

export interface Regulator {
    regulator_id: number;
    code: string;
    name: string;
    country: string | null;
}

export interface ScopeDocument {
    document_id: number;
    title: string;
    department: string | null;
    doc_type: string | null;
    status: string;
}

export interface NewCheck {
    title: string;
    regulator: string;
    description: string | null;
    effective_date: string | null;
    issued_on: string | null;
    departments: string[] | null;
    documents: number[] | null;
    submitted_by: string | null;
    version_of?: string | null;
    requirements_file?: File | null;
    requirement_rows?: { text: string; reference: string }[];
    fill_uncovered?: boolean;
    /** The confirmed column mapping for requirements_file (saved when save). */
    requirements_mapping?: ConfirmedMapping | null;
    files: File[];
}

/** Requirements import: which column holds what (owner 2026-11-07, "both"). */
export type MappingRole = 'text' | 'external_id' | 'reference' | 'kind' | 'quote';
export type ColumnMap = Partial<Record<MappingRole, string | null>>;

export interface SavedMapping {
    mapping_id: number;
    headings: { columns: string[]; header: boolean };
    mapping: ColumnMap;
    created_by: string | null;
    created_at: string | null;
    updated_by: string | null;
    updated_at: string | null;
    used_count: number;
    last_used_at: string | null;
}

export interface RequirementsPreview {
    file: string;
    header: boolean;
    columns: string[];
    headings_key: string;
    rows: number;
    requirements: number;
    sample: string[][];
    guess: ColumnMap;
    saved: SavedMapping | null;
    mapping: ColumnMap;
    template: boolean;
}

export interface ConfirmedMapping {
    header: boolean;
    mapping: ColumnMap;
    save: boolean;
}

/** A6: severity and priority rules set by the user. */
export type Level = 'Low' | 'Medium' | 'High' | 'Critical';
export type LevelOrOff = Level | 'off';

export interface ScoringRules {
    severity: Record<string, Level>;
    penalty_raises_to: LevelOrOff;
    priority: { p1_level: LevelOrOff; p1_days: number; p2_level: LevelOrOff; p2_days: number; overdue_counts?: boolean; overdue_within_days?: number | null };
}

export interface ScoringVersion {
    rules: ScoringRules;
    /** null = the defaults (nobody has changed them). */
    version: number | null;
    changed_by: string | null;
    changed_at: string | null;
    note: string | null;
}

export interface ScoringSettings extends ScoringVersion {
    defaults: ScoringRules;
    levels: Level[];
    labels: Record<string, string>;
}

export interface Recalculated {
    check_id: string;
    findings: number;
    changed: number;
    basis_filled: number;
    priority_before: Record<string, number>;
    priority_after: Record<string, number>;
}
