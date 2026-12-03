import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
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

/** Home page: counts and recent syncs from the regulatory library, with the analysis and policy modules shown as placeholders until they are connected. */
@Component({
    selector: 'app-overview',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, TagModule, TooltipModule],
    templateUrl: './overview.component.html'
})
export class OverviewComponent implements OnInit {
    private api = inject(CrawlerApiService);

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
