import { Component, ElementRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { DocumentViewerComponent } from '../document-viewer/document-viewer.component';
import { RegulationVersion } from '../../models/regulatory.model';
import { fmtDate, fmtDateTime, fmtNumber } from '../../utils/display';
import { CompareResult, Segment, changedWindow, compareVersions } from '../../utils/version-compare';
import { fmtMonthYear, versionNumber } from '../../utils/versions';

type RowKind = 'same' | 'removed' | 'added' | 'changed';

/** One aligned row of the side-by-side view, or a fold standing for unchanged lines left out. */
interface SideRow {
    kind: RowKind;
    /** The older version's side; null when the line was put in. */
    left: Segment[] | null;
    /** The newer version's side; null when the line was taken out. */
    right: Segment[] | null;
    hunk: number | null;
    index: number;
    folded: number;
}

/**
 * The one place for a regulation's stored versions. A strip of version cards oldest to newest
 * (as the policy module shows a document's versions); a card opens that version to read, as
 * stored. One button, Compare versions, puts two versions side by side, the older on the left
 * and the newer on the right, aligned line by line: a line taken out is red on the left, a
 * line put in is green on the right, a modified line is yellow on both sides with the changed
 * words marked. Unchanged stretches fold away unless Whole text is on; previous and next step
 * through the changes; the pair can be stepped through the history or chosen per column.
 * Versions are numbered 1..N for people (utils/versions.ts); the database id is a tooltip.
 */
@Component({
    selector: 'app-version-history',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, SelectModule, TagModule, TooltipModule, DocumentViewerComponent],
    templateUrl: './version-history.component.html'
})
export class VersionHistoryComponent {
    private host = inject(ElementRef<HTMLElement>);

    /** Newest first, as `GET /regulation/{id}/versions` returns them. */
    readonly versions = input.required<RegulationVersion[]>();
    /** The version the API reports active, if any. */
    readonly activeId = input<number | null>(null);
    /** The version whose status is being changed right now (its button spins). */
    readonly busyId = input<number | null>(null);
    readonly canSetStatus = input(false);
    /** Where Set active lives when this screen cannot do it (Library Details points at the record). */
    readonly recordLink = input<unknown[] | null>(null);

    readonly setStatus = output<RegulationVersion>();

    /** The version open to read; null until the versions arrive, then the latest. */
    readonly selectedId = signal<number | null>(null);
    readonly comparing = signal(false);
    /** The two sides of the comparison; null means the latest and the one before it. */
    readonly olderId = signal<number | null>(null);
    readonly newerId = signal<number | null>(null);
    readonly changesOnly = signal(true);
    readonly atHunk = signal(0);

    readonly oldestFirst = computed(() => [...this.versions()].reverse());
    readonly latestId = computed(() => this.versions()[0]?.version_id ?? null);
    readonly selected = computed(() => this.byId(this.selectedId()) ?? this.versions()[0] ?? null);
    readonly newer = computed<RegulationVersion | null>(() => this.byId(this.newerId()) ?? this.versions()[0] ?? null);
    readonly older = computed<RegulationVersion | null>(() => {
        const chosen = this.byId(this.olderId());
        if (chosen) return chosen;
        const n = this.newer();
        if (!n) return null;
        const i = this.versions().findIndex((v) => v.version_id === n.version_id);
        return this.versions()[i + 1] ?? this.versions()[i - 1] ?? null;
    });
    readonly versionOptions = computed(() => this.versions().map((v) => ({ label: `Version ${this.numberOf(v)} · ${fmtDate(v.created_at)}`, value: v.version_id })));
    readonly comparison = computed<CompareResult | null>(() => {
        const o = this.older();
        const n = this.newer();
        if (!o || !n || o.version_id === n.version_id) return null;
        return compareVersions(o.content_text, n.content_text);
    });
    /** Lines added and removed against the version before, by version id; for the cards. */
    readonly changes = computed(() => {
        const vs = this.versions();
        const out = new Map<number, { added: number; removed: number }>();
        for (let i = 0; i < vs.length - 1; i++) {
            const d = compareVersions(vs[i + 1].content_text, vs[i].content_text);
            out.set(vs[i].version_id, { added: d.added, removed: d.removed });
        }
        return out;
    });
    /** The aligned rows of the side-by-side view, folded to the changed passages unless Whole text is on. */
    readonly rows = computed<SideRow[]>(() => {
        const c = this.comparison();
        if (!c) return [];
        const all: SideRow[] = c.lines.map((line, index) => {
            const same = line.segments.filter((s) => s.kind === 'same');
            switch (line.kind) {
                case 'removed':
                    return { kind: 'removed', left: line.segments, right: null, hunk: line.hunk, index, folded: 0 };
                case 'added':
                    return { kind: 'added', left: null, right: line.segments, hunk: line.hunk, index, folded: 0 };
                case 'changed':
                    return {
                        kind: 'changed',
                        left: line.segments.filter((s) => s.kind !== 'added'),
                        right: line.segments.filter((s) => s.kind !== 'removed'),
                        hunk: line.hunk,
                        index,
                        folded: 0
                    };
                default:
                    return { kind: 'same', left: same, right: same, hunk: null, index, folded: 0 };
            }
        });
        if (!this.changesOnly()) return all;
        const show = changedWindow(c.lines);
        const out: SideRow[] = [];
        let folded = 0;
        all.forEach((row, index) => {
            if (show[index]) {
                if (folded) out.push({ kind: 'same', left: null, right: null, hunk: null, index, folded });
                folded = 0;
                out.push(row);
            } else folded++;
        });
        if (folded) out.push({ kind: 'same', left: null, right: null, hunk: null, index: all.length, folded });
        return out;
    });
    /** Position of the newer side in oldest-first order, for stepping the pair through the history. */
    readonly pairIndex = computed(() => this.oldestFirst().findIndex((v) => v.version_id === this.newer()?.version_id));

    readonly fmtDate = fmtDate;
    readonly fmtDateTime = fmtDateTime;
    readonly fmtMonthYear = fmtMonthYear;
    readonly fmtNumber = fmtNumber;

    constructor() {
        // a new list of versions (another record, or a status change) starts again: read the latest
        effect(() => {
            const vs = this.versions();
            const sel = this.selectedId();
            if (sel == null || !vs.some((v) => v.version_id === sel)) {
                this.selectedId.set(vs[0]?.version_id ?? null);
                this.comparing.set(false);
                this.olderId.set(null);
                this.newerId.set(null);
                this.atHunk.set(0);
            }
        });
    }

    numberOf(v: RegulationVersion | null): number {
        return v ? versionNumber(this.versions(), v.version_id) : 0;
    }

    isLatest(v: RegulationVersion): boolean {
        return v.version_id === this.latestId();
    }

    /** The row the API reports as active, or any row whose own status is active (the API lets several be). */
    isActive(v: RegulationVersion): boolean {
        return v.version_id === this.activeId() || v.status === 'active';
    }

    /** How a card is outlined: the one being read, or the two sides of the comparison. */
    cardState(v: RegulationVersion): 'reading' | 'older' | 'newer' | null {
        if (this.comparing()) {
            if (v.version_id === this.newer()?.version_id) return 'newer';
            if (v.version_id === this.older()?.version_id) return 'older';
            return null;
        }
        return v.version_id === this.selected()?.version_id ? 'reading' : null;
    }

    /** The status word on a card: Latest, Active, both, or Earlier. */
    word(v: RegulationVersion): string {
        const parts: string[] = [];
        if (this.isLatest(v)) parts.push('Latest');
        if (this.isActive(v)) parts.push('Active');
        return parts.length ? parts.join(' · ') : 'Earlier';
    }

    /** One line on a card about what changed against the version before. */
    changeLine(v: RegulationVersion): string {
        const n = this.numberOf(v);
        if (n <= 1) return 'First stored copy';
        const c = this.changes().get(v.version_id);
        if (!c) return v.content_text ? '' : 'No text stored (a file)';
        if (!c.added && !c.removed) return `Same text as Version ${n - 1}`;
        return `+${fmtNumber(c.added)} / -${fmtNumber(c.removed)} lines`;
    }

    idTip(v: RegulationVersion): string {
        return `Stored ${fmtDateTime(v.created_at)} · database id ${v.version_id}`;
    }

    /** A card: read that version. */
    select(v: RegulationVersion): void {
        this.selectedId.set(v.version_id);
        this.comparing.set(false);
    }

    /** The one button: the most recent pair whose text differs, side by side; else the latest pair. */
    startCompare(): void {
        const vs = this.versions();
        if (vs.length < 2) return;
        const differs = vs.find((v, i) => i < vs.length - 1 && (this.changes().get(v.version_id)?.added || this.changes().get(v.version_id)?.removed));
        this.newerId.set(differs?.version_id ?? null);
        this.olderId.set(null);
        this.atHunk.set(0);
        this.comparing.set(true);
    }

    stopCompare(): void {
        this.comparing.set(false);
    }

    chooseOlder(id: number | null): void {
        this.olderId.set(id);
        this.atHunk.set(0);
    }

    chooseNewer(id: number | null): void {
        this.newerId.set(id);
        this.olderId.set(null);
        this.atHunk.set(0);
    }

    /** Move the pair one step through the history: Version 1 to 2, 2 to 3, and so on. */
    stepPair(delta: number): void {
        const list = this.oldestFirst();
        const i = this.pairIndex() + delta;
        if (i < 1 || i >= list.length) return;
        this.newerId.set(list[i].version_id);
        this.olderId.set(list[i - 1].version_id);
        this.atHunk.set(0);
    }

    canStepPair(delta: number): boolean {
        const i = this.pairIndex() + delta;
        return i >= 1 && i < this.oldestFirst().length;
    }

    /** Step to the previous or next change and scroll it into view. */
    step(delta: number): void {
        const c = this.comparison();
        if (!c || !c.hunks) return;
        const next = (this.atHunk() + delta + c.hunks) % c.hunks;
        this.atHunk.set(next);
        setTimeout(() => {
            const el = this.host.nativeElement.querySelector(`[data-hunk="${next}"]`) as HTMLElement | null;
            el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        });
    }

    /** Background of one side of a row. */
    cellClass(row: SideRow, side: 'left' | 'right'): string {
        const text = side === 'left' ? row.left : row.right;
        if (row.kind === 'same') return '';
        if (text === null) return 'bg-surface-100 dark:bg-surface-800';
        if (row.kind === 'changed') return 'bg-yellow-100 dark:bg-yellow-900/30';
        return row.kind === 'removed' ? 'bg-red-100 dark:bg-red-900/30' : 'bg-green-100 dark:bg-green-900/30';
    }

    private byId(id: number | null): RegulationVersion | null {
        return id == null ? null : (this.versions().find((v) => v.version_id === id) ?? null);
    }
}
