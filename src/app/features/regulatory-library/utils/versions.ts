import { RegulationVersion } from '../models/regulatory.model';

/**
 * Stored versions come from the API newest first, keyed by a database id. People count them the
 * other way: the first stored copy is Version 1 and the newest is Version N. These helpers give
 * every screen the same number for the same version; the database id stays in tooltips only.
 */

/** 1 for the oldest stored version, `versions.length` for the newest; 0 when the id is unknown. */
export function versionNumber(versions: readonly RegulationVersion[], versionId: number | null | undefined): number {
    if (versionId == null) return versions.length;
    const i = versions.findIndex((v) => v.version_id === versionId);
    return i < 0 ? 0 : versions.length - i;
}

/** "Mar 2026", for the version cards. */
export function fmtMonthYear(value: string | null | undefined): string {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
}
