import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { Subscription, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { AuthService } from '@/core/services/auth.service';
import { AnalysisListRow, AnalysisRow, ResultSummary } from '../../models/analysis.model';
import { Uc15ApiService } from '../../services/uc15-api.service';
import { fmtDateTime, isLive, progressText, stateLabel, stateSeverity } from '../../utils/analysis-display';
import { uc15ErrorText } from '../../utils/uc15-errors';

/**
 * The Requirements tab of a library record (Library Details and the Regulation detail page).
 * Until the requirement register exists (plan B1), it shows the signed-in person's own analyses of
 * this regulation from GET /v1/analyses: the latest one with its counts and a link to it, the
 * earlier ones below, and "Analyse" when there is none. Without UC15.ANALYSIS:VIEW it shows the
 * note the library had before, and makes no call.
 */
@Component({
    selector: 'app-regulation-analyses',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, TagModule],
    templateUrl: './regulation-analyses.component.html'
})
export class RegulationAnalysesComponent {
    private api = inject(Uc15ApiService);
    private auth = inject(AuthService);

    readonly regulationId = input.required<number>();

    readonly canView = this.auth.hasPermission(PERMISSIONS.uc15AnalysisView);
    readonly canAdd = this.auth.hasPermission(PERMISSIONS.uc15AnalysisAdd);

    readonly loading = signal(false);
    readonly error = signal<string | null>(null);
    readonly row = signal<AnalysisListRow | null>(null);
    /** Counts of the latest analysis, once it is done and its result is still kept. */
    readonly summary = signal<ResultSummary | null>(null);

    readonly fmtDateTime = fmtDateTime;
    readonly stateLabel = stateLabel;
    readonly stateSeverity = stateSeverity;
    readonly progressText = progressText;
    readonly isLive = isLive;

    private sub: Subscription | null = null;

    constructor() {
        effect(() => {
            const id = this.regulationId();
            untracked(() => this.load(id));
        });
    }

    load(id = this.regulationId()): void {
        if (!this.canView) return;
        this.sub?.unsubscribe();
        this.loading.set(true);
        this.error.set(null);
        this.row.set(null);
        this.summary.set(null);
        this.sub = this.api
            .analyses(false, { quiet: true })
            .pipe(
                map((r) => r.analyses.find((a) => a.regulation_id === id) ?? null),
                switchMap((row) => {
                    this.row.set(row);
                    if (!row || row.state !== 'done' || row.result !== 'available') return of(null);
                    return this.api.analysis(row.job_id, { quiet: true }).pipe(
                        map((v) => v.summary ?? null),
                        catchError(() => of(null))
                    );
                })
            )
            .subscribe({
                next: (s) => {
                    this.summary.set(s);
                    this.loading.set(false);
                },
                error: (err) => {
                    this.error.set(uc15ErrorText(err));
                    this.loading.set(false);
                }
            });
    }

    /** Earlier analyses still listed (newest first); the API keeps them under the latest. */
    earlier(row: AnalysisListRow): AnalysisRow[] {
        return row.versions ?? [];
    }
}
