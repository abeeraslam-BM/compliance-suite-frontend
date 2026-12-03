import { CheckStatus } from '../../regulation-checks/models/regulation-check.model';

/** Policy -> Regulation checks (D81): one policy checked against every regulation of the chosen regulators. */
export interface PolicyCheckSummary {
    requirements: number;
    verdicts: Record<string, number>;
    findings: number;
    priority: Record<string, number>;
    manual_needed: number;
    needs_review: number;
    errors: number;
}

export interface PolicyRegulationCount {
    check_id: string;
    title: string;
    duties: number;
    verdicts: Record<string, number>;
}

export interface PolicySummary {
    regulations: PolicyRegulationCount[];
    clauses: { with_text: number; linked: number; internal_rule: number };
}

export interface PolicyCheck {
    compared_with?: { check_id: string; version: string | null } | null;
    check_id: string;
    policy: string;
    document_id: number;
    country: string | null;
    regulators: string[];
    regulator_names: string | null;
    status: CheckStatus;
    step: number | null;
    progress: { done: number; total: number };
    error: string | null;
    version: number;
    created_at: string;
    started_at: string | null;
    finished_at: string | null;
    next_try_at: string | null;
    archived: { at: string; by: string | null } | null;
    summary: PolicyCheckSummary | null;
    policy_summary: PolicySummary | null;
    submitted_by: string | null;
    regulations?: { check_id: string; title: string; regulator: string; version: number }[];
}

export interface PolicyDocument {
    document_id: number;
    code: string | null;
    title: string;
    version: string | null;
    doc_type: string | null;
    status: string;
}

export interface PolicyOptions {
    countries: { country: string; regulators: { code: string; name: string }[] }[];
    documents: PolicyDocument[];
    saved_scope: { country: string; regulators: string[]; set_by: string | null; set_at: string } | null;
}

export interface ScopePreview {
    regulations: { check_id: string; title: string; regulator: string; version: number; duties: number }[];
    duties: number;
}

export interface MapDuty {
    requirement_id: number;
    external_id: string;
    text: string;
    verdict: string | null;
    role: string;
    quote: string | null;
    regulation: string;
    regulation_check: string;
}

export interface MapClause {
    clause_id: number;
    parent_id: number | null;
    level: number | null;
    number: string | null;
    heading: string | null;
    text: string | null;
    status: 'linked' | 'internal_rule' | 'heading';
    regulations: string[];
    duties: MapDuty[];
}

export type ChangeOutcome = 'lost_cover' | 'new_conflict' | 'weaker' | 'not_judged' | 'moved' | 'improved';

export interface ChangedClause {
    clause_id: number;
    number: string | null;
    heading: string | null;
    text: string | null;
    change?: string;
}

export interface VersionChange {
    requirement_id: number;
    external_id: string;
    regulation: string;
    text: string;
    outcome: ChangeOutcome;
    fix_applied?: boolean;
    was: string;
    now: string | null;
    changed_clauses: ChangedClause[];
    now_covered_by: ChangedClause[];
}

export interface FollowUpSummary {
    solved: number;
    better_not_solved: number;
    fix_applied: number;
    still_open: number;
    newly_broken: number;
    to_review: number;
}

export interface StillOpen {
    requirement_id: number;
    external_id: string;
    regulation: string;
    text: string;
    verdict: string;
}

export interface ReviewNote {
    requirement_id: number;
    regulation: string;
    text: string;
    quote: string | null;
    why: string | null;
    clauses: ChangedClause[];
}

export interface VersionChanges {
    follow_up: boolean;
    summary: FollowUpSummary;
    still_open: StillOpen[];
    review_notes: ReviewNote[];
    compared_with: { check_id: string; version: string | null };
    clauses: { same: number; edited: number; removed: number; new: number };
    duties: Record<ChangeOutcome | 'no_change' | 'new_duty', number>;
    items: VersionChange[];
    removed_internal_rules: ChangedClause[];
}

export interface PolicyMap {
    check_id: string;
    document_id: number;
    policy: string;
    counts: { linked: number; internal_rule: number };
    clauses: MapClause[];
}
