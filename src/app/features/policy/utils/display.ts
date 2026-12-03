import { DocStatus, LibraryDoc, Visibility } from '../models/library.model';

export const BASE = '/policy';

export type Tone = 'success' | 'warn' | 'danger' | 'info' | 'secondary';

const STATUS: Record<DocStatus, { label: string; tone: Tone }> = {
    published: { label: 'Published', tone: 'success' },
    draft: { label: 'In review', tone: 'warn' },
    superseded: { label: 'Superseded', tone: 'secondary' }
};

export const statusLabel = (s: string) => STATUS[s as DocStatus]?.label ?? s;
export const statusTone = (s: string): Tone => STATUS[s as DocStatus]?.tone ?? 'secondary';

const VERDICT: Record<string, { label: string; tone: Tone }> = {
    covered: { label: 'Covered', tone: 'success' },
    partial: { label: 'Partial', tone: 'warn' },
    gap: { label: 'Gap', tone: 'danger' },
    conflict: { label: 'Conflict', tone: 'danger' },
    out_of_scope: { label: 'Out of scope', tone: 'secondary' }
};

export const verdictLabel = (v: string | null) => (v ? (VERDICT[v]?.label ?? v) : 'Not judged');
export const verdictTone = (v: string | null): Tone => (v ? (VERDICT[v]?.tone ?? 'secondary') : 'secondary');

const VISIBILITY: Record<Visibility, string> = { all: 'All staff', dept: 'Department only', restricted: 'Compliance and Risk only' };
export const visibilityLabel = (v: Visibility | null | undefined) => VISIBILITY[v ?? 'all'];

/** Days to the date; negative when past, null without one. */
export function daysUntil(iso: string | null | undefined): number | null {
    const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((new Date(+m[1], +m[2] - 1, +m[3]).getTime() - today.getTime()) / 86400000);
}

/** 'yyyy-mm-dd' to a local date. */
export function toDate(iso: string | null | undefined): Date | null {
    const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

export function toIso(date: Date | null | undefined): string | null {
    if (!date) return null;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Only published documents have a review that can fall due. */
export const reviewIn = (d: LibraryDoc) => (d.status === 'published' ? daysUntil(d.review_date) : null);
