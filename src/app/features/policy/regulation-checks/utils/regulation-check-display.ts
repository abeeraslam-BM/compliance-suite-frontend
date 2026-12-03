import { CheckStatus, FindingKind } from '../models/regulation-check.model';

type Tone = 'success' | 'info' | 'warn' | 'danger' | 'secondary' | 'contrast';

export const statusText: Record<CheckStatus | string, string> = {
    queued: 'Queued',
    running: 'Running',
    waiting: 'Waiting for model service',
    completed: 'Done',
    completed_with_errors: 'Done with errors',
    failed: 'Failed'
};

export const statusTone: Record<CheckStatus | string, Tone> = {
    queued: 'secondary',
    running: 'info',
    waiting: 'warn',
    completed: 'success',
    completed_with_errors: 'warn',
    failed: 'danger'
};

export const kindText: Record<FindingKind | string, string> = { conflict: 'Conflict', gap: 'Gap', partial: 'Partial', stricter: 'Stricter', no_longer_required: 'No longer required' };
export const kindTone: Record<FindingKind | string, Tone> = { conflict: 'danger', gap: 'warn', partial: 'info', stricter: 'secondary' };

export function priorityTone(priority: string | null): Tone {
    return priority === 'P1' ? 'danger' : priority === 'P2' ? 'warn' : 'secondary';
}

export function isRunning(status: CheckStatus): boolean {
    return status === 'queued' || status === 'running' || status === 'waiting';
}

export interface DiffPart {
    text: string;
    change: 'same' | 'added' | 'removed';
}

/** Word diff of the current and suggested text (longest common subsequence), for the highlight. */
export function wordDiff(before: string | null, after: string | null): DiffPart[] {
    const a = (before ?? '').split(/(\s+)/).filter((w) => w);
    const b = (after ?? '').split(/(\s+)/).filter((w) => w);
    if (a.length * b.length > 4_000_000) return [{ text: after ?? '', change: 'added' }];
    const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    const out: DiffPart[] = [];
    const push = (text: string, change: DiffPart['change']) => {
        const last = out[out.length - 1];
        if (last && last.change === change) last.text += text;
        else out.push({ text, change });
    };
    let i = 0,
        j = 0;
    while (i < a.length && j < b.length) {
        if (a[i] === b[j]) {
            push(a[i], 'same');
            i++;
            j++;
        } else if (lcs[i + 1][j] >= lcs[i][j + 1]) push(a[i++], 'removed');
        else push(b[j++], 'added');
    }
    while (i < a.length) push(a[i++], 'removed');
    while (j < b.length) push(b[j++], 'added');
    return out;
}

/** A12 (2.17): what a fix does, in words: "Add to policy", "Change procedure" ... */
export function actionText(type: string | null | undefined, docType: string | null | undefined): string {
    const doc = (docType || 'policy').toLowerCase();
    const what = doc === 'procedure' ? 'procedure' : doc === 'tor' ? 'TOR' : doc === 'framework' ? 'framework' : 'policy';
    if (type === 'modify') return `Change ${what}`;
    if (type === 'remove' || type === 'delete') return `Remove from ${what}`;
    if (type === 'clarify') return `Clarify ${what}`;
    return `Add to ${what}`;
}
