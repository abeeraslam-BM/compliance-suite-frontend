import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { AuthService } from '@/core/services/auth.service';
import { AnalysisListRow, AnalysisRow } from '@/features/analysis/models/analysis.model';
import { Uc15ApiService } from '@/features/analysis/services/uc15-api.service';
import { uc15ErrorText } from '@/features/analysis/utils/uc15-errors';
import { Run } from '@/features/regulatory-library/models/regulatory.model';
import { CrawlerApiService } from '@/features/regulatory-library/services/crawler-api.service';
import { acronymOf, alertSeverity, apiErrorText, fmtDateTime, fmtDuration, fmtNumber, runStateLabel, runStateSeverity } from '@/features/regulatory-library/utils/display';

/** One country row of the "Library by country" card. */
interface CountryCount {
    name: string;
    total: number;
}

/** One step of the "how a change reaches your policies" strip. */
interface PipelineStep {
    who: string;
    title: string;
    text: string;
    link: string;
}

/** The most analyses whose counts the "Requirements to review" tile reads (one call each). */
const REVIEW_TILE_MAX = 50;

/** A regulation's newest finished analysis whose result is still kept, if any (`versions` is newest first). */
function latestFinished(row: AnalysisListRow): AnalysisRow | null {
    return [row, ...(row.versions ?? [])].find((a) => a.state === 'done' && a.result === 'available') ?? null;
}

/** Home page: counts and recent syncs from the regulatory library, requirements to review from compliance analysis, and the policy module as a placeholder until it is connected. */
@Component({
    selector: 'app-overview',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, TagModule, TooltipModule],
    templateUrl: './overview.component.html'
})
export class OverviewComponent implements OnInit {
    private api = inject(CrawlerApiService);
    private uc15 = inject(Uc15ApiService);

    /** The tile reads UC-15 only for people who may see analyses; others keep the placeholder. */
    readonly canSeeAnalysis = inject(AuthService).hasPermission(PERMISSIONS.uc15AnalysisView);

    // regulations({limit: 1}): total in the library and the per-country split
    readonly regulationsTotal = signal<number | null>(null);
    readonly countries = signal<CountryCount[]>([]);
    readonly countrySummary = signal('');
    readonly loadingRegulations = signal(true);
    readonly regulationsError = signal<string | null>(null);

    // metrics(): changes still pending review
    readonly pendingTotal = signal<number | null>(null);
    readonly loadingMetrics = signal(true);
    readonly metricsError = signal<string | null>(null);

    // uc15.analyses() + each latest finished analysis's summary: requirements flagged for review
    readonly reviewTotal = signal<number | null>(null);
    readonly reviewAnalyses = signal(0);
    readonly loadingReview = signal(false);
    readonly reviewError = signal<string | null>(null);

    // runs({limit: 6}): the recent activity timeline
    readonly runs = signal<Run[]>([]);
    readonly loadingRuns = signal(true);
    readonly runsError = signal<string | null>(null);

    readonly steps: PipelineStep[] = [
        {
            who: 'Regulatory Library',
            title: '1. Detect and publish',
            text: 'The crawler finds new or amended regulations. A reviewer checks the changes and publishes them to the library.',
            link: '/regulatory/updates'
        },
        {
            who: 'Compliance Analysis',
            title: '2. Extract requirements',
            text: 'Each published regulation is read for requirements and activities. A reviewer accepts them into the library.',
            link: '/analysis/queue'
        },
        {
            who: 'Policy Compliance',
            title: '3. Check policies',
            text: 'Policies and procedures are checked against the requirements. Each gap gets a suggested change for the owner to decide.',
            link: '/policy/checks'
        }
    ];

    readonly fmtDateTime = fmtDateTime;
    readonly fmtNumber = fmtNumber;
    readonly fmtDuration = fmtDuration;
    readonly runStateLabel = runStateLabel;
    readonly runStateSeverity = runStateSeverity;
    readonly alertSeverity = alertSeverity;

    ngOnInit(): void {
        this.refresh();
    }

    /** Reloads every card; each request fails on its own and leaves the others in place. */
    refresh(): void {
        this.loadRegulations();
        this.loadMetrics();
        this.loadRuns();
        this.loadReview();
    }

    /**
     * Requirements to review: the sum of `needs_review` over the newest finished analysis of each
     * regulation the person analysed (GET /v1/analyses, then each one's job view). A job view that
     * fails is left out rather than failing the tile. Counts in the list rows (plan B2) will replace
     * the per-analysis calls.
     */
    private loadReview(): void {
        if (!this.canSeeAnalysis) return;
        this.loadingReview.set(true);
        this.reviewError.set(null);
        this.uc15
            .analyses(false, { quiet: true })
            .pipe(
                map((r) =>
                    r.analyses
                        .map(latestFinished)
                        .filter((a): a is AnalysisRow => a !== null)
                        .slice(0, REVIEW_TILE_MAX)
                ),
                switchMap((finished) => {
                    this.reviewAnalyses.set(finished.length);
                    if (!finished.length) return of([] as number[]);
                    return forkJoin(
                        finished.map((a) =>
                            this.uc15.analysis(a.job_id, { quiet: true }).pipe(
                                map((v) => v.summary?.needs_review ?? 0),
                                catchError(() => of(0))
                            )
                        )
                    );
                })
            )
            .subscribe({
                next: (counts) => {
                    this.reviewTotal.set(counts.reduce((s, n) => s + n, 0));
                    this.loadingReview.set(false);
                },
                error: (err) => {
                    this.reviewError.set(uc15ErrorText(err));
                    this.loadingReview.set(false);
                }
            });
    }

    reviewCaption(): string {
        const n = this.reviewAnalyses();
        return n ? `Flagged in your latest ${n === 1 ? 'analysis' : n + ' analyses'}` : 'No finished analysis yet';
    }

    private loadRegulations(): void {
        this.loadingRegulations.set(true);
        this.regulationsError.set(null);
        this.api.regulations({ limit: 1 }).subscribe({
            next: (r) => {
                const rows = Object.entries(r.data ?? {}).map(([name, v]) => ({ name, total: v?.total ?? 0 }));
                const listed = rows.filter((c) => c.name !== 'Unlisted').sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
                const unlisted = rows.filter((c) => c.name === 'Unlisted');
                this.regulationsTotal.set(r.pagination?.total ?? rows.reduce((s, c) => s + c.total, 0));
                this.countries.set(listed);
                this.countrySummary.set([...listed, ...unlisted].map((c) => c.name).join(', '));
                this.loadingRegulations.set(false);
            },
            error: (err) => {
                this.regulationsError.set(apiErrorText(err));
                this.loadingRegulations.set(false);
            }
        });
    }

    private loadMetrics(): void {
        this.loadingMetrics.set(true);
        this.metricsError.set(null);
        this.api.metrics().subscribe({
            next: (m) => {
                const p = m.pending_review ?? {};
                this.pendingTotal.set(Object.values(p).reduce((s, n) => s + (n ?? 0), 0));
                this.loadingMetrics.set(false);
            },
            error: (err) => {
                this.metricsError.set(apiErrorText(err));
                this.loadingMetrics.set(false);
            }
        });
    }

    private loadRuns(): void {
        this.loadingRuns.set(true);
        this.runsError.set(null);
        this.api.runs({ limit: 6 }).subscribe({
            next: (r) => {
                this.runs.set(r.runs ?? []);
                this.loadingRuns.set(false);
            },
            error: (err) => {
                this.runsError.set(apiErrorText(err));
                this.loadingRuns.set(false);
            }
        });
    }

    /** "Sync: CBE, SAMA", or the job name when the run lists no regulators. */
    runTitle(run: Run): string {
        const names = (run.regulators ?? []).map(acronymOf).filter(Boolean);
        return `Sync: ${names.length ? names.join(', ') : run.job}`;
    }

    /** "2 new · 1 amended · 0 withdrawn · 4m 30s", or "no change record" when the run stored no counts. */
    runSummary(run: Run): string {
        const c = run.changes;
        const counts = c ? `${fmtNumber(c.new?.total ?? 0)} new · ${fmtNumber(c.modified?.total ?? 0)} amended · ${fmtNumber(c.deleted?.total ?? 0)} withdrawn` : 'no change record';
        return `${counts} · ${fmtDuration(run.seconds)}`;
    }

    /** Timeline dot colour by run state. */
    dotClass(run: Run): string {
        return run.state === 'finished' ? 'bg-green-500' : run.state === 'failed' ? 'bg-red-500' : 'bg-surface-400';
    }

    alertTooltip(run: Run): string {
        return run.alerts?.length ? run.alerts[0].message : '';
    }
}
