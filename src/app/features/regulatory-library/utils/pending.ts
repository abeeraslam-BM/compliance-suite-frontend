import { ChangeType, Run, RunsResponse } from '../models/regulatory.model';

/**
 * Changes still awaiting a decision, by type, over every run the listing matches: the `pending`
 * block `GET /runs` carries since CHG-037 (permission UC2.LIBRARY:VIEW). An API copy from before
 * that change has no block, and the page's own runs are summed instead, which stops at the
 * page's limit. The crawler's `GET /metrics` holds the same figures, but the suite gateway allows
 * it only with SUITE.HEALTH:VIEW, which a compliance officer does not have (docs/11 section 6).
 */
export function pendingByType(r: RunsResponse): Record<ChangeType, number> {
    if (r.pending) return { new: r.pending.new, modified: r.pending.modified, deleted: r.pending.deleted };
    return sumPending(r.runs ?? []);
}

/** The per-run counts of one page added up. */
export function sumPending(runs: Run[]): Record<ChangeType, number> {
    const sum: Record<ChangeType, number> = { new: 0, modified: 0, deleted: 0 };
    for (const run of runs) {
        for (const type of Object.keys(sum) as ChangeType[]) sum[type] += run.changes?.[type]?.pending ?? 0;
    }
    return sum;
}
