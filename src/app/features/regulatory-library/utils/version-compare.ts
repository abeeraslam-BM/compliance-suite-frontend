import { DiffKind, diffLines } from './text-diff';

/** A run of text inside one line: unchanged, taken out, or put in. */
export interface Segment {
    kind: DiffKind;
    text: string;
}

/**
 * One line of the comparison. `changed` is a line that exists on both sides with words taken
 * out and put in; `hunk` numbers the block of consecutive changes the line belongs to, for
 * stepping through them, and is null on unchanged lines.
 */
export interface CompareLine {
    kind: DiffKind | 'changed';
    segments: Segment[];
    hunk: number | null;
}

export interface CompareResult {
    lines: CompareLine[];
    /** Lines added and removed, as the line comparison counts them (a changed line counts once on each side). */
    added: number;
    removed: number;
    hunks: number;
    truncated: boolean;
}

/** Above this many words on either side of a changed line, the line is shown whole on both sides. */
const MAX_WORDS = 400;

/**
 * The stored text of two versions compared the way a reader wants to see it: line by line, and
 * inside a line that was edited, word by word, so a changed figure or a deleted clause stands
 * out instead of two whole paragraphs. Runs in the browser; the API has no comparison route.
 */
export function compareVersions(before: string | null | undefined, after: string | null | undefined): CompareResult {
    const d = diffLines(clean(before), clean(after));
    const lines: CompareLine[] = [];
    let hunks = 0;
    let i = 0;
    while (i < d.lines.length) {
        const line = d.lines[i];
        if (line.kind === 'same') {
            lines.push({ kind: 'same', segments: [{ kind: 'same', text: line.text }], hunk: null });
            i++;
            continue;
        }
        // a block of removed lines, then added lines (the line comparison emits them in that order)
        const removed: string[] = [];
        const added: string[] = [];
        while (i < d.lines.length && d.lines[i].kind === 'removed') removed.push(d.lines[i++].text);
        while (i < d.lines.length && d.lines[i].kind === 'added') added.push(d.lines[i++].text);
        const hunk = hunks++;
        const pairs = d.truncated ? 0 : Math.min(removed.length, added.length);
        for (let k = 0; k < pairs; k++) {
            const words = diffWords(removed[k], added[k]);
            if (words) lines.push({ kind: 'changed', segments: words, hunk });
            else {
                // too different to be one edited line: the old paragraph out, the new one in
                lines.push({ kind: 'removed', segments: [{ kind: 'removed', text: removed[k] }], hunk });
                lines.push({ kind: 'added', segments: [{ kind: 'added', text: added[k] }], hunk });
            }
        }
        for (let k = pairs; k < removed.length; k++) lines.push({ kind: 'removed', segments: [{ kind: 'removed', text: removed[k] }], hunk });
        for (let k = pairs; k < added.length; k++) lines.push({ kind: 'added', segments: [{ kind: 'added', text: added[k] }], hunk });
    }
    return { lines, added: d.added, removed: d.removed, hunks, truncated: d.truncated };
}

/** Below this share of words in common, two lines are a replacement, not an edit. */
const MIN_SHARED = 0.5;

/**
 * Word-level comparison of one edited line: unchanged words stay, the rest is marked out or in.
 * Null when the two lines share too few words (a paragraph rewritten, or a long line): marking
 * the odd "the" and "of" they have in common would only make noise.
 */
export function diffWords(before: string, after: string): Segment[] | null {
    const a = tokens(before);
    const b = tokens(after);
    if (a.length > MAX_WORDS || b.length > MAX_WORDS) return null;
    const n = a.length;
    const m = b.length;
    const table: Uint16Array[] = [];
    for (let i = 0; i <= n; i++) table.push(new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
        }
    }
    const wordsA = a.filter((t) => t.trim().length).length;
    const wordsB = b.filter((t) => t.trim().length).length;
    // the shared run counts spaces too; halve it for a fair share of words
    if (table[0][0] / 2 < MIN_SHARED * Math.max(wordsA, wordsB)) return null;
    const out: Segment[] = [];
    const push = (kind: DiffKind, text: string) => {
        const last = out[out.length - 1];
        if (last && last.kind === kind) last.text += text;
        else out.push({ kind, text });
    };
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
        if (a[i] === b[j]) {
            push('same', a[i]);
            i++;
            j++;
        } else if (table[i + 1][j] >= table[i][j + 1]) {
            push('removed', a[i++]);
        } else {
            push('added', b[j++]);
        }
    }
    for (; i < n; i++) push('removed', a[i]);
    for (; j < m; j++) push('added', b[j]);
    return out;
}

/** Zero-width and direction marks out: two lines that differ only by one of them read the same. */
function clean(text: string | null | undefined): string {
    return (text ?? '').replace(/[\u200b-\u200f\ufeff]/g, '');
}

/** Words and the spaces between them, so the line can be put back together unchanged. */
function tokens(text: string): string[] {
    return text.split(/(\s+)/).filter((t) => t.length > 0);
}

/** Which lines to show in "changes only" view: every changed hunk with `context` lines around it. */
export function changedWindow(lines: CompareLine[], context = 2): boolean[] {
    const show = new Array<boolean>(lines.length).fill(false);
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].kind === 'same') continue;
        for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k++) show[k] = true;
    }
    return show;
}
