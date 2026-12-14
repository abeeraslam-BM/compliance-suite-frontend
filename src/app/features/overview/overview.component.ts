import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { AuthService } from '@/core/services/auth.service';
import { AnalysisListRow, AnalysisRow } from '@/features/analysis/models/analysis.model';
import { Uc15ApiService } from '@/features/analysis/services/uc15-api.service';
import { uc15ErrorText } from '@/features/analysis/utils/uc15-errors';
import { Run } from '@/features/regulatory-library/models/regulatory.model';
import { CrawlerApiService } from '@/features/regulatory-library/services/crawler-api.service';
import { RegulationCheck } from '@/features/policy/regulation-checks/models/regulation-check.model';
import { RegulationCheckApiService } from '@/features/policy/regulation-checks/services/regulation-check-api.service';
import { pendingByType } from '@/features/regulatory-library/utils/pending';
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

/** A regulation's newest finished analysis whose result is still kept, if any (`versions` is newest first). */
function latestFinished(row: AnalysisListRow): AnalysisRow | null {
    return [row, ...(row.versions ?? [])].find((a) => a.state === 'done' && a.result === 'available') ?? null;
}

/** Home page: counts and recent syncs from the regulatory library, requirements to review from compliance analysis, and open findings from the policy module for people who may see it. */
@Component({
    selector: 'app-overview',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, TagModule, TooltipModule],
    templateUrl: './overview.component.html'
})
export class OverviewComponent implements OnInit {
    private api = inject(CrawlerApiService);
    private uc15 = inject(Uc15ApiService);
    private policy = inject(RegulationCheckApiService);

    /** The tile reads UC-15 only for people who may see analyses; others keep the placeholder. */
    readonly canSeeAnalysis = inject(AuthService).hasPermission(PERMISSIONS.uc15AnalysisView);
    /** The tile reads the policy module only for people who may see it (UC108.POLICY:VIEW); others keep the placeholder. */
    readonly canSeePolicy = inject(AuthService).hasPermission(PERMISSIONS.uc108PolicyView);

    // regulations({limit: 1}): total in the library and the per-country split
    readonly regulationsTotal = signal<number | null>(null);
    readonly countries = signal<CountryCount[]>([]);
    readonly countrySummary = signal('');
    readonly loadingRegulations = signal(true);
    readonly regulationsError = signal<string | null>(null);

    // changes still pending review: summed from the runs' own counts (GET /metrics is admin-only through the gateway)
    readonly pendingTotal = signal<number | null>(null);
    readonly loadingMetrics = signal(true);
    readonly metricsError = signal<string | null>(null);

    // uc15.analyses() + each latest finished analysis's summary: requirements flagged for review
    readonly reviewTotal = signal<number | null>(null);
    readonly reviewAnalyses = signal(0);
    readonly loadingReview = signal(false);
    readonly reviewError = signal<string | null>(null);

    // policy.checks(): the sum of `to_fix` over the latest check of each regulation, as the Compliance Checks page's To fix tile
    readonly findingsTotal = signal<number | null>(null);
    readonly findingsP1 = signal(0);
    readonly findingsChecks = signal(0);
    readonly loadingFindings = signal(false);
    readonly findingsError = signal<string | null>(null);

    // runs({limit: 100}): the pending counts over every listed run; the newest 6 make the activity timeline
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
        this.loadRuns();
        this.loadReview();
        this.loadFindings();
    }

    /**
     * Open findings: the Compliance Checks page's To fix number, so the two never disagree. GET /checks lists every
     * check; the latest per regulation (regulator + title, newest created_at) counts, the same grouping that page uses.
     */
    private loadFindings(): void {
        if (!this.canSeePolicy) return;
        this.loadingFindings.set(true);
        this.findingsError.set(null);
        this.policy.checks().subscribe({
            next: (checks) => {
                const latest = this.latestPerRegulation(checks);
                this.findingsChecks.set(latest.length);
                this.findingsTotal.set(latest.reduce((n, c) => n + (c.counts?.to_fix ?? 0), 0));
                this.findingsP1.set(latest.reduce((n, c) => n + (c.counts?.p1 ?? 0), 0));
                this.loadingFindings.set(false);
            },
            error: (err) => {
                this.findingsError.set(apiErrorText(err, 'The policy module did not answer'));
                this.loadingFindings.set(false);
            }
        });
    }

    private latestPerRegulation(checks: RegulationCheck[]): RegulationCheck[] {
        const byTitle = new Map<string, RegulationCheck>();
        checks.forEach((c) => {
            const key = `${c.regulator}|${c.title}`.toLowerCase();
            const seen = byTitle.get(key);
            if (!seen || c.created_at.localeCompare(seen.created_at) > 0) byTitle.set(key, c);
        });
        return [...byTitle.values()];
    }

    findingsCaption(): string {
        const n = this.findingsChecks();
        if (!n) return 'No regulation checked yet';
        return `${n} regulation${n === 1 ? '' : 's'} checked · ${fmtNumber(this.findingsP1())} priority P1`;
    }

    /**
     * Requirements to review: the sum of `needs_review` over the newest finished analysis of each
     * regulation the person analysed, from the counts each row of GET /v1/analyses carries (B2): one call.
     */
    private loadReview(): void {
        if (!this.canSeeAnalysis) return;
        this.loadingReview.set(true);
        this.reviewError.set(null);
        this.uc15.analyses(false, { quiet: true }).subscribe({
            next: (r) => {
                const finished = r.analyses.map(latestFinished).filter((a): a is AnalysisRow => a !== null);
                this.reviewAnalyses.set(finished.length);
                this.reviewTotal.set(finished.reduce((sum, a) => sum + (a.summary?.needs_review ?? 0), 0));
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

    /**
     * One `GET /runs` serves two cards: the newest six runs are the activity timeline, and its
     * `pending` block (every run, not only the page; CHG-037) is "updates to review", the same
     * figures as the crawler's `GET /metrics`, which the suite gateway allows only with
     * SUITE.HEALTH:VIEW.
     */
    private loadRuns(): void {
        this.loadingRuns.set(true);
        this.loadingMetrics.set(true);
        this.runsError.set(null);
        this.metricsError.set(null);
        this.api.runs({ limit: 100 }).subscribe({
            next: (r) => {
                const runs = r.runs ?? [];
                this.runs.set(runs.slice(0, 6));
                const p = pendingByType(r);
                this.pendingTotal.set(p.new + p.modified + p.deleted);
                this.loadingRuns.set(false);
                this.loadingMetrics.set(false);
            },
            error: (err) => {
                this.runsError.set(apiErrorText(err));
                this.metricsError.set(apiErrorText(err));
                this.loadingRuns.set(false);
                this.loadingMetrics.set(false);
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
