import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToggleButtonModule } from 'primeng/togglebutton';
import { TooltipModule } from 'primeng/tooltip';
import { Subscription, timer } from 'rxjs';
import { StatCardComponent } from '@/shared/components/stat-card/stat-card.component';
import { CrawlerApiService } from '@/features/regulatory-library/services/crawler-api.service';
import { MetricsResponse, SchedulerJob, SchedulerJobsResponse } from '@/features/regulatory-library/models/regulatory.model';
import { TagSeverity, alertSeverity, fmtDateTime, fmtDuration, fmtNumber, runStateSeverity } from '@/features/regulatory-library/utils/display';
import { ServiceHealth, ServiceStatus, SuiteHealthService } from '../services/suite-health.service';

/** The `api` object of GET /metrics, which the shared model leaves untyped. */
interface ApiMetrics {
    since?: string;
    total_requests?: number;
    by_route?: Record<string, RouteMetric>;
}

interface RouteMetric {
    count: number;
    errors_4xx: number;
    errors_5xx: number;
    avg_ms: number;
    max_ms: number;
}

interface RouteRow extends RouteMetric {
    route: string;
}

interface JobRow {
    job: string;
    runs: number;
    failed: number;
    avg_seconds: number | null;
    last_finished_at: string | null;
}

interface ServiceCard {
    key: 'identity' | 'crawler' | 'policy';
    name: string;
    path: string;
    health: ServiceHealth | null;
    checking: boolean;
}

const AUTO_REFRESH_MS = 30_000;

/**
 * Service Health: one card per service (GET /auth/health, GET /crawlerapi/health,
 * GET /policyapi/health through SuiteHealthService), then the crawler's own counters
 * (GET /crawlerapi/metrics) and its schedule (GET /crawlerapi/scheduler/jobs) through
 * CrawlerApiService. Read-only; the optional 30 s auto-refresh stops when the page is left.
 * Metrics and scheduler are only requested when the crawler health probe got an answer, so a
 * crawler that is down costs one grey tag, not three failed calls per refresh.
 */
@Component({
    selector: 'app-service-health',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, TableModule, TagModule, ToggleButtonModule, TooltipModule, StatCardComponent],
    templateUrl: './service-health.component.html'
})
export class ServiceHealthComponent implements OnInit, OnDestroy {
    private suite = inject(SuiteHealthService);
    private api = inject(CrawlerApiService);

    // service cards
    readonly identity = signal<ServiceHealth | null>(null);
    readonly crawler = signal<ServiceHealth | null>(null);
    readonly policy = signal<ServiceHealth | null>(null);
    readonly checkingIdentity = signal(false);
    readonly checkingCrawler = signal(false);
    readonly checkingPolicy = signal(false);
    readonly cards = computed<ServiceCard[]>(() => [
        { key: 'identity', name: 'Identity service', path: this.suite.identityPath, health: this.identity(), checking: this.checkingIdentity() },
        { key: 'crawler', name: 'Crawler API (UC-2)', path: this.suite.crawlerPath, health: this.crawler(), checking: this.checkingCrawler() },
        { key: 'policy', name: 'Policy API (UC-108)', path: this.suite.policyPath, health: this.policy(), checking: this.checkingPolicy() }
    ]);
    readonly anyChecking = computed(() => this.checkingIdentity() || this.checkingCrawler() || this.checkingPolicy());

    // crawler metrics
    readonly metrics = signal<MetricsResponse | null>(null);
    readonly loadingMetrics = signal(false);
    readonly metricsError = signal<string | null>(null);
    readonly apiMetrics = computed<ApiMetrics>(() => (this.metrics()?.api as ApiMetrics | null | undefined) ?? {});
    readonly routeRows = computed<RouteRow[]>(() =>
        Object.entries(this.apiMetrics().by_route ?? {})
            .map(([route, m]) => ({ route, ...m }))
            .sort((a, b) => b.count - a.count)
    );
    readonly jobRows = computed<JobRow[]>(() => Object.entries(this.metrics()?.jobs ?? {}).map(([job, m]) => ({ job, ...m })));
    readonly databaseRows = computed<{ key: string; value: string }[]>(() => {
        const db = this.metrics()?.database;
        if (!db || typeof db !== 'object') return [];
        return Object.entries(db as Record<string, unknown>).map(([key, value]) => ({
            key,
            value: value == null ? '—' : typeof value === 'number' ? fmtNumber(value) : typeof value === 'object' ? JSON.stringify(value) : String(value)
        }));
    });

    // scheduler
    readonly scheduler = signal<SchedulerJobsResponse | null>(null);
    readonly loadingScheduler = signal(false);
    readonly schedulerError = signal<string | null>(null);

    // refresh
    readonly lastRefresh = signal<string | null>(null);
    autoRefresh = false;
    private auto: Subscription | null = null;

    readonly fmtDateTime = fmtDateTime;
    readonly fmtDuration = fmtDuration;
    readonly fmtNumber = fmtNumber;
    readonly runStateSeverity = runStateSeverity;
    readonly alertSeverity = alertSeverity;

    ngOnInit(): void {
        this.refresh();
    }

    ngOnDestroy(): void {
        this.auto?.unsubscribe();
        this.auto = null;
    }

    // ── refresh ─────────────────────────────────────────────────────────

    refresh(): void {
        this.lastRefresh.set(new Date().toISOString());
        this.checkingIdentity.set(true);
        this.suite.identityHealth().subscribe((h) => {
            this.identity.set(h);
            this.checkingIdentity.set(false);
        });
        this.checkingPolicy.set(true);
        this.suite.policyHealth().subscribe((h) => {
            this.policy.set(h);
            this.checkingPolicy.set(false);
        });
        this.checkingCrawler.set(true);
        this.suite.crawlerHealth().subscribe((h) => {
            this.crawler.set(h);
            this.checkingCrawler.set(false);
            if (h.status === 'unreachable') {
                const why = `Crawler API not reachable (${h.detail}); not requested.`;
                this.metricsError.set(why);
                this.schedulerError.set(why);
                return;
            }
            this.loadMetrics();
            this.loadScheduler();
        });
    }

    toggleAuto(on: boolean): void {
        this.autoRefresh = on;
        this.auto?.unsubscribe();
        this.auto = on ? timer(AUTO_REFRESH_MS, AUTO_REFRESH_MS).subscribe(() => this.refresh()) : null;
    }

    // ── crawler metrics and scheduler ───────────────────────────────────

    loadMetrics(): void {
        this.loadingMetrics.set(true);
        this.metricsError.set(null);
        this.api.metrics().subscribe({
            next: (m) => {
                this.metrics.set(m);
                this.loadingMetrics.set(false);
            },
            error: (err) => {
                this.metricsError.set(err?.error?.detail ?? err?.message ?? 'The crawler API did not answer.');
                this.loadingMetrics.set(false);
            }
        });
    }

    loadScheduler(): void {
        this.loadingScheduler.set(true);
        this.schedulerError.set(null);
        this.api.schedulerJobs().subscribe({
            next: (r) => {
                this.scheduler.set(r);
                this.loadingScheduler.set(false);
            },
            error: (err) => {
                this.schedulerError.set(err?.error?.detail ?? err?.message ?? 'The crawler API did not answer.');
                this.loadingScheduler.set(false);
            }
        });
    }

    // ── display helpers ─────────────────────────────────────────────────

    statusLabel(status: ServiceStatus): string {
        return status === 'healthy' ? 'Healthy' : status === 'degraded' ? 'Degraded' : 'Unreachable';
    }

    statusSeverity(status: ServiceStatus): TagSeverity {
        return status === 'healthy' ? 'success' : status === 'degraded' ? 'warn' : 'secondary';
    }

    statusIcon(status: ServiceStatus): string {
        return status === 'healthy' ? 'pi pi-check-circle' : status === 'degraded' ? 'pi pi-exclamation-circle' : 'pi pi-minus-circle';
    }

    /** "64.2" style milliseconds, one decimal at most. */
    fmtMs(n: number | null | undefined): string {
        if (n == null) return '—';
        return n.toLocaleString('en-GB', { maximumFractionDigits: 1 });
    }

    scheduleText(j: SchedulerJob): string {
        if (!j.schedule) return j.trigger ?? '—';
        return Object.entries(j.schedule)
            .map(([k, v]) => `${k}=${v}`)
            .join(' ');
    }
}
