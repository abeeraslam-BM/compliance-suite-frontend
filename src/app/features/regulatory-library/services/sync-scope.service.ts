import { Injectable, signal } from '@angular/core';
import { SyncScope, SyncSchedule } from '../models/regulatory.model';

const STORAGE_KEY = 'uc02.sync-scope.v1';

const DEFAULT_SCHEDULE: SyncSchedule = { mode: 'manual', time: '02:00', weekday: 0 };

const EMPTY: SyncScope = { country: null, regulators: [], schedule: DEFAULT_SCHEDULE, savedAt: null, lastTest: null };

/**
 * The client's sync scope (country, ticked regulators, schedule). The crawler API has no endpoint
 * to store a client's scope, so it lives in browser storage for now; the gap is listed in the
 * README. Everything here degrades to the empty scope when storage is unavailable.
 */
@Injectable({ providedIn: 'root' })
export class SyncScopeService {
    private readonly _scope = signal<SyncScope>(this.read());
    readonly scope = this._scope.asReadonly();

    save(scope: Omit<SyncScope, 'savedAt'>): SyncScope {
        const next: SyncScope = { ...scope, savedAt: new Date().toISOString() };
        this._scope.set(next);
        this.write(next);
        return next;
    }

    recordTest(ok: boolean, message: string): void {
        const next: SyncScope = { ...this._scope(), lastTest: { ok, at: new Date().toISOString(), message } };
        this._scope.set(next);
        this.write(next);
    }

    private read(): SyncScope {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return EMPTY;
            const parsed = JSON.parse(raw) as Partial<SyncScope>;
            return {
                country: parsed.country ?? null,
                regulators: Array.isArray(parsed.regulators) ? parsed.regulators : [],
                schedule: { ...DEFAULT_SCHEDULE, ...(parsed.schedule ?? {}) },
                savedAt: parsed.savedAt ?? null,
                lastTest: parsed.lastTest ?? null
            };
        } catch {
            return EMPTY;
        }
    }

    private write(scope: SyncScope): void {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(scope));
        } catch {
            // private window or storage blocked: the screen still works for this session
        }
    }
}
