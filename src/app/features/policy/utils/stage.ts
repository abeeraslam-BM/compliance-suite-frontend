import { DocOverview } from '../models/library.model';
import { BASE, Tone } from './display';

/** D108: the five stages every document goes through; 'done' = checked, nothing open, nothing waiting. */
export type StageKey = 'add' | 'publish' | 'check' | 'review' | 'fix' | 'done';

export const STAGES: { key: Exclude<StageKey, 'done'>; label: string; help: string }[] = [
    { key: 'add', label: 'Add', help: 'Uploaded, details and clauses being confirmed' },
    { key: 'publish', label: 'Publish', help: 'Published, not checked yet' },
    { key: 'check', label: 'Check', help: 'A check is running' },
    { key: 'review', label: 'Review', help: 'Findings waiting for a decision' },
    { key: 'fix', label: 'Fix', help: 'Accepted fixes waiting for a new version' }
];

const LOOK: Record<StageKey, { label: string; tone: Tone }> = {
    add: { label: 'Add', tone: 'warn' },
    publish: { label: 'Never checked', tone: 'warn' },
    check: { label: 'Checking', tone: 'info' },
    review: { label: 'Review', tone: 'danger' },
    fix: { label: 'Fix', tone: 'info' },
    done: { label: 'Up to date', tone: 'success' }
};

export const stageLabel = (s: StageKey) => LOOK[s].label;
export const stageTone = (s: StageKey) => LOOK[s].tone;
export const stageIndex = (s: StageKey) => (s === 'done' ? STAGES.length : STAGES.findIndex((x) => x.key === s));

/** The stage, from what the overview counts: draft → Add; a check running → Check; open findings → Review;
 *  accepted fixes → Fix; published and never checked → Publish; else Up to date. */
export function stageOf(d: Pick<DocOverview, 'status' | 'running' | 'open' | 'accepted' | 'checks'>): StageKey {
    if (d.status === 'draft') return 'add';
    if (d.running) return 'check';
    if (d.open > 0) return 'review';
    if (d.accepted > 0) return 'fix';
    if (!d.checks) return 'publish';
    return 'done';
}

export interface NextStep {
    label: string;
    link: unknown[];
    query?: Record<string, string | number>;
}

/** Where the row's "Next step" leads. */
export function nextStep(d: DocOverview): NextStep {
    const check = (c: { kind: string; check_id: string }) => [BASE, c.kind === 'policy' ? 'policy-checks' : 'regulation-checks', c.check_id];
    switch (stageOf(d)) {
        case 'add':
            return { label: 'Finish review', link: [BASE, 'upload'], query: { document: d.document_id } };
        case 'check':
            return { label: 'Watch progress', link: check(d.running!) };
        case 'review':
            return { label: `Review ${d.open} finding${d.open === 1 ? '' : 's'}`, link: [BASE, 'library', d.document_id], query: { tab: 'compliance' } };
        case 'fix':
            return { label: `${d.accepted} fix${d.accepted === 1 ? '' : 'es'} to put in a new version`, link: [BASE, 'library', d.document_id], query: { tab: 'compliance' } };
        case 'publish':
            return { label: 'Check now', link: [BASE, 'policy-checks', 'new'], query: { document: d.document_id } };
        default:
            return { label: 'Open', link: [BASE, 'library', d.document_id] };
    }
}
