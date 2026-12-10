import { ChangeType, Run } from '../models/regulatory.model';

/**
 * Changes still awaiting a decision, by type, summed from the counts each run carries
 * (`GET /runs`, permission UC2.LIBRARY:VIEW). The crawler's `GET /metrics` holds the same figures,
 * but the suite gateway allows it only with SUITE.HEALTH:VIEW, which a compliance officer does not
 * have (docs/11 section 6).
 */
export function pendingByType(runs: Run[]): Record<ChangeType, number> {
    const sum: Record<ChangeType, number> = { new: 0, modified: 0, deleted: 0 };
    for (const run of runs) {
        for (const type of Object.keys(sum) as ChangeType[]) sum[type] += run.changes?.[type]?.pending ?? 0;
    }
    return sum;
}
