export type DiffKind = 'same' | 'added' | 'removed';

export interface DiffLine {
    kind: DiffKind;
    text: string;
}

export interface DiffResult {
    lines: DiffLine[];
    added: number;
    removed: number;
    /** True when the inputs were too long for a line-by-line comparison and were shown whole. */
    truncated: boolean;
}

/** Above this many lines on either side the quadratic comparison is skipped. */
const MAX_LINES = 3000;

/**
 * Line-based comparison of two texts (longest common subsequence), for showing an amendment
 * against the previous stored version. The API has no diff endpoint, so this runs in the browser.
 */
export function diffLines(before: string | null | undefined, after: string | null | undefined): DiffResult {
    const a = splitLines(before);
    const b = splitLines(after);
    if (a.length > MAX_LINES || b.length > MAX_LINES) {
        return {
            lines: [...a.map((text) => ({ kind: 'removed' as DiffKind, text })), ...b.map((text) => ({ kind: 'added' as DiffKind, text }))],
            added: b.length,
            removed: a.length,
            truncated: true
        };
    }
    // LCS table, one row per line of `a`
    const n = a.length;
    const m = b.length;
    const table: Uint16Array[] = [];
    for (let i = 0; i <= n; i++) table.push(new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
        }
    }
    const lines: DiffLine[] = [];
    let i = 0;
    let j = 0;
    let added = 0;
    let removed = 0;
    while (i < n && j < m) {
        if (a[i] === b[j]) {
            lines.push({ kind: 'same', text: a[i] });
            i++;
            j++;
        } else if (table[i + 1][j] >= table[i][j + 1]) {
            lines.push({ kind: 'removed', text: a[i] });
            removed++;
            i++;
        } else {
            lines.push({ kind: 'added', text: b[j] });
            added++;
            j++;
        }
    }
    for (; i < n; i++) {
        lines.push({ kind: 'removed', text: a[i] });
        removed++;
    }
    for (; j < m; j++) {
        lines.push({ kind: 'added', text: b[j] });
        added++;
    }
    return { lines, added, removed, truncated: false };
}

function splitLines(text: string | null | undefined): string[] {
    if (!text) return [];
    return text
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((l) => l.replace(/\s+$/, ''))
        .filter((l, idx, arr) => !(l === '' && arr[idx - 1] === ''));
}
