import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { AuthService } from '@/core/services/auth.service';
import { AnalysisListRow, AnalysisRow, Page, RegisterRequirementRow } from '../../models/analysis.model';
import { Uc15ApiService } from '../../services/uc15-api.service';
import { dispositionLabel, dispositionSeverity, fmtDateTime, isLive, prioritySeverity, progressText, stateLabel, stateSeverity } from '../../utils/analysis-display';
import { uc15ErrorText } from '../../utils/uc15-errors';
import { RegisterRequirementPanelComponent } from '../register-requirement-panel/register-requirement-panel.component';

/** Requirements per page in the tab's table. */
const PAGE_SIZE = 10;

/**
 * The Requirements tab of a library record (Library Details and the Regulation detail page).
 * The regulation's current requirements from the register (GET /v1/register/requirements with
 * `regulation_id`): its counts, a short paged table whose rows open the register side panel, and
 * "View in register". Below, the signed-in person's own analyses of it from GET /v1/analyses (the
 * latest with a link, the earlier ones under it), or "Analyse" when there is none. If the register
 * can't be read (storage off), the tab says so and still shows the person's analyses. Without
 * UC15.ANALYSIS:VIEW it shows the note the library had before, and makes no call.
 */
@Component({
    selector: 'app-regulation-analyses',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, TableModule, TagModule, TooltipModule, RegisterRequirementPanelComponent],
    templateUrl: './regulation-analyses.component.html'
})
export class RegulationAnalysesComponent {
    private api = inject(Uc15ApiService);
    private auth = inject(AuthService);

    readonly regulationId = input.required<number>();

    readonly canView = this.auth.hasPermission(PERMISSIONS.uc15AnalysisView);
    readonly canAdd = this.auth.hasPermission(PERMISSIONS.uc15AnalysisAdd);
    readonly pageSize = PAGE_SIZE;

    // ── the register ────────────────────────────────────────────────────
    readonly page = signal<Page<RegisterRequirementRow> | null>(null);
    readonly pageLoading = signal(false);
    readonly registerError = signal<string | null>(null);
    readonly counts = signal<{ review: number; activities: number } | null>(null);
    first = 0;

    // ── the person's own analyses ───────────────────────────────────────
    readonly loading = signal(false);
    readonly error = signal<string | null>(null);
    readonly row = signal<AnalysisListRow | null>(null);

    // ── the side panel ──────────────────────────────────────────────────
    panelOpen = false;
    readonly panelId = signal<number | null>(null);

    readonly fmtDateTime = fmtDateTime;
    readonly stateLabel = stateLabel;
    readonly stateSeverity = stateSeverity;
    readonly progressText = progressText;
    readonly isLive = isLive;
    readonly dispositionLabel = dispositionLabel;
    readonly dispositionSeverity = dispositionSeverity;
    readonly prioritySeverity = prioritySeverity;

    private subs: Subscription[] = [];

    constructor() {
        effect(() => {
            const id = this.regulationId();
            untracked(() => this.load(id));
        });
    }

    load(id = this.regulationId()): void {
        if (!this.canView) return;
        this.subs.forEach((s) => s.unsubscribe());
        this.first = 0;
        this.page.set(null);
        this.counts.set(null);
        this.registerError.set(null);
        this.row.set(null);
        this.error.set(null);
        this.loading.set(true);
        this.subs = [
            this.api.analyses(false, { quiet: true }).subscribe({
                next: (r) => {
                    this.row.set(r.analyses.find((a) => a.regulation_id === id) ?? null);
                    this.loading.set(false);
                },
                error: (err) => {
                    this.error.set(uc15ErrorText(err));
                    this.loading.set(false);
                }
            }),
            forkJoin({
                review: this.api.registerRequirements({ regulation_id: id, review: true, size: 1 }, { quiet: true }).pipe(map((p) => p.total)),
                activities: this.api.registerActivities({ regulation_id: id, size: 1 }, { quiet: true }).pipe(map((p) => p.total))
            })
                .pipe(catchError(() => of(null)))
                .subscribe((c) => this.counts.set(c))
        ];
        this.loadPage(id);
    }

    onPage(event: TableLazyLoadEvent): void {
        const first = event.first ?? 0;
        if (first === this.first && this.page()) return;
        this.first = first;
        this.loadPage();
    }

    loadPage(id = this.regulationId()): void {
        this.pageLoading.set(true);
        this.subs.push(
            this.api.registerRequirements({ regulation_id: id, page: Math.floor(this.first / PAGE_SIZE) + 1, size: PAGE_SIZE }, { quiet: true }).subscribe({
                next: (p) => {
                    this.page.set(p);
                    this.pageLoading.set(false);
                },
                error: (err) => {
                    this.registerError.set(uc15ErrorText(err));
                    this.pageLoading.set(false);
                }
            })
        );
    }

    open(r: RegisterRequirementRow): void {
        this.panelId.set(r.requirement_id);
        this.panelOpen = true;
    }

    /** Earlier analyses still listed (newest first); the API keeps them under the latest. */
    earlier(row: AnalysisListRow): AnalysisRow[] {
        return row.versions ?? [];
    }
}
