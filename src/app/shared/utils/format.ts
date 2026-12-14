/**
 * Date and number formatting shared by every module, so the same value reads the same on every
 * page: "24 Nov 2026, 16:00", "24 Nov 2026", "47,376", and an em-dash when there is nothing to show.
 * The feature folders' display helpers re-export these; import from here for new code.
 */

/** "24 Nov 2026, 16:00", or an em-dash when there is nothing to show. */
export function fmtDateTime(value: string | null | undefined): string {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** "24 Nov 2026" for a date without a time, or an em-dash. */
export function fmtDate(value: string | null | undefined): string {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** "47,376", or an em-dash. */
export function fmtNumber(n: number | null | undefined): string {
    if (n == null) return '—';
    return n.toLocaleString('en-GB');
}
