import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

// Severity variants map to a coloured icon-tile + accent line, so callers can
// convey status alongside the raw number (e.g. red for "failed", green for
// "passed"). "neutral" is the plain surface-color default.
export type StatCardSeverity = 'neutral' | 'info' | 'success' | 'danger' | 'warning';

// Optional trend indicator — small chip next to the value showing % delta.
export interface StatCardTrend {
    value: number; // percentage delta, e.g. 4.2
    direction: 'up' | 'down'; // arrow direction
    // Whether an "up" arrow means "good news". For a pass-count card, up=good
    // (green). For a fail-count card, up=bad (red). Defaults to true.
    upIsGood?: boolean;
}

// Reusable KPI/stat card. Purely presentational — the parent computes its
// value and hands it down. Drop wherever a labelled count / metric belongs.
//
// Example:
//   <app-stat-card label="Total Controls" [value]="7" icon="pi pi-shield" />
//   <app-stat-card label="Failed" [value]="failedCount" icon="pi pi-times-circle" severity="danger" />
//   <app-stat-card label="Pass Rate" value="87%" icon="pi pi-check" severity="success" [progress]="87" />
//   <app-stat-card label="Revenue" value="$12.4k" icon="pi pi-wallet" severity="info"
//                  [trend]="{ value: 4.2, direction: 'up' }" />
@Component({
    selector: 'app-stat-card',
    standalone: true,
    imports: [CommonModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './stat-card.component.html',
    styleUrl: './stat-card.component.scss'
})
export class StatCardComponent {
    /** The metric name shown as the small label above the value. */
    @Input({ required: true }) label = '';
    /** The metric itself — number for counts, string for pre-formatted values. */
    @Input({ required: true }) value: number | string = 0;
    /** Optional PrimeIcons class (e.g. 'pi pi-shield') rendered in the tile. */
    @Input() icon: string | null = null;
    /** Colour intent for the icon tile + accent bar. */
    @Input() severity: StatCardSeverity = 'neutral';
    /** Optional caption under the value (e.g. "vs 12 last month"). */
    @Input() description: string | null = null;
    /** Optional trend chip (e.g. { value: 4.2, direction: 'up' }). */
    @Input() trend: StatCardTrend | null = null;
    /** Optional progress bar at bottom, 0-100. Useful for pass rate / completion. */
    @Input() progress: number | null = null;

    // Tailwind classes for the icon-tile background per severity — kept as a
    // lookup so the template can pick without embedding a switch. Gradient
    // fill + soft glow for a "board-tile" feel.
    get iconTileClass(): string {
        switch (this.severity) {
            case 'success':
                return 'bg-gradient-to-br from-emerald-400 to-green-600 text-white shadow-lg shadow-green-500/30';
            case 'danger':
                return 'bg-gradient-to-br from-rose-400 to-red-600 text-white shadow-lg shadow-red-500/30';
            case 'info':
                return 'bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-lg shadow-blue-500/30';
            case 'warning':
                return 'bg-gradient-to-br from-amber-400 to-orange-600 text-white shadow-lg shadow-amber-500/30';
            default:
                return 'bg-gradient-to-br from-slate-400 to-slate-600 text-white shadow-lg shadow-slate-500/30';
        }
    }

    // Faint tinted background for the whole card — pulls the eye without
    // shouting. Uses /5 alpha in light mode, /10 in dark.
    get cardTintClass(): string {
        switch (this.severity) {
            case 'success':
                return 'from-green-50/60 to-transparent dark:from-green-900/20';
            case 'danger':
                return 'from-red-50/60 to-transparent dark:from-red-900/20';
            case 'info':
                return 'from-blue-50/60 to-transparent dark:from-blue-900/20';
            case 'warning':
                return 'from-amber-50/60 to-transparent dark:from-amber-900/20';
            default:
                return 'from-surface-50/60 to-transparent dark:from-surface-800/40';
        }
    }

    // Left accent bar (2px) in the severity colour — quick visual scan aid.
    get accentBarClass(): string {
        switch (this.severity) {
            case 'success':
                return 'bg-green-500';
            case 'danger':
                return 'bg-red-500';
            case 'info':
                return 'bg-blue-500';
            case 'warning':
                return 'bg-amber-500';
            default:
                return 'bg-surface-400';
        }
    }

    // Progress bar fill colour — matches severity.
    get progressFillClass(): string {
        switch (this.severity) {
            case 'success':
                return 'bg-gradient-to-r from-emerald-400 to-green-500';
            case 'danger':
                return 'bg-gradient-to-r from-rose-400 to-red-500';
            case 'info':
                return 'bg-gradient-to-r from-sky-400 to-blue-500';
            case 'warning':
                return 'bg-gradient-to-r from-amber-400 to-orange-500';
            default:
                return 'bg-gradient-to-r from-slate-400 to-slate-500';
        }
    }

    // Trend chip colour: up-is-good defaults to true, so up=green / down=red.
    // Callers who need the opposite (e.g. a "failures went up" card) set upIsGood:false.
    get trendChipClass(): string {
        if (!this.trend) return '';
        const good = (this.trend.upIsGood ?? true) ? this.trend.direction === 'up' : this.trend.direction === 'down';
        return good ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300';
    }

    // Progress width, clamped so the bar can't overflow if a caller passes
    // 120 for "over-target" cases.
    get progressWidth(): string {
        if (this.progress == null) return '0%';
        return `${Math.max(0, Math.min(100, this.progress))}%`;
    }
}
