import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AuthService } from '@/core/services/auth.service';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { TabsModule } from 'primeng/tabs';
import { TextareaModule } from 'primeng/textarea';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';
import { forkJoin, of } from 'rxjs';
import { CurrentUserService } from '@/core/services/current-user.service';
import { DocumentViewerComponent } from '../../components/document-viewer/document-viewer.component';
import { GuardRecord, RegulationDetail, RegulationVersion, Run, RunChange } from '../../models/regulatory.model';
import { CrawlerApiService } from '../../services/crawler-api.service';
import { CHANGE_LABEL, DECISION_LABEL, changeSeverity, decisionSeverity, detailText, fmtDate, fmtDateTime } from '../../utils/display';
import { DiffResult, diffLines } from '../../utils/text-diff';

/**
 * Review one change from a sync: the regulation as the crawler now sees it against the version the
 * library holds, then accept or reject. Accepting an amendment keeps the new version; rejecting it
 * restores the previous one. Accepting a new regulation lets it into the library.
 */
@Component({
    selector: 'app-change-review',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, TagModule, TabsModule, TextareaModule, TooltipModule, DocumentViewerComponent],
    templateUrl: './change-review.component.html'
})
export class ChangeReviewComponent implements OnInit {
    private api = inject(CrawlerApiService);
    readonly canApprove = inject(AuthService).hasPermission(PERMISSIONS.uc2ChangeApprove);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private toast = inject(MessageService);
    private user = inject(CurrentUserService);

    readonly runId = signal(0);
    readonly changeId = signal(0);
    readonly run = signal<Run | null>(null);
    readonly change = signal<RunChange | null>(null);
    readonly siblings = signal<RunChange[]>([]);
    readonly regulation = signal<RegulationDetail | null>(null);
    readonly versions = signal<RegulationVersion[]>([]);
    readonly loading = signal(true);
    readonly error = signal<string | null>(null);
    readonly deciding = signal(false);
    note = '';

    readonly newVersion = computed(() => this.versions().find((v) => v.version_id === this.change()?.version_id) ?? null);
    readonly previousVersion = computed(() => this.versions().find((v) => v.version_id === this.change()?.previous_version_id) ?? null);

    readonly diff = computed<DiffResult | null>(() => {
        const a = this.previousVersion();
        const b = this.newVersion();
        if (!a || !b) return null;
        return diffLines(a.content_text, b.content_text);
    });

    readonly nextPending = computed(() => {
        const current = this.change();
        const list = this.siblings();
        if (!current) return null;
        const idx = list.findIndex((c) => c.change_id === current.change_id);
        return list.slice(idx + 1).find((c) => c.decision === 'pending') ?? list.slice(0, idx).find((c) => c.decision === 'pending') ?? null;
    });

    readonly reason = computed(() => detailText(this.change()?.detail, 'reason') ?? detailText(this.change()?.detail, 'summary'));

    /** CHG-008: the guard's record when the row is held; `guardUnavailable` when the route could not be read (no gateway rule yet). */
    readonly guard = signal<GuardRecord | null>(null);
    readonly guardUnavailable = signal(false);
    readonly isHeld = computed(() => this.change()?.review_status === 'quarantine');

    /** What each of the guard's reason codes means to a reviewer. */
    readonly GUARD_REASONS: Record<string, string> = {
        instruction_phrase: 'The document contains text addressed to the analyst or the model',
        marker_copy: 'The document contains a copy of the marker the crawler puts around sources',
        hidden_text_share: 'A large share of the document is text hidden from a reader'
    };

    guardReason(code: string): string {
        return this.GUARD_REASONS[code] ?? code;
    }

    readonly CHANGE_LABEL = CHANGE_LABEL;
    readonly DECISION_LABEL = DECISION_LABEL;
    readonly changeSeverity = changeSeverity;
    readonly decisionSeverity = decisionSeverity;
    readonly fmtDate = fmtDate;
    readonly fmtDateTime = fmtDateTime;

    ngOnInit(): void {
        this.route.paramMap.subscribe((p) => {
            this.runId.set(Number(p.get('runId')));
            this.changeId.set(Number(p.get('changeId')));
            this.load();
        });
    }

    load(): void {
        this.loading.set(true);
        this.error.set(null);
        this.note = '';
        this.guard.set(null);
        this.guardUnavailable.set(false);
        forkJoin([this.api.run(this.runId()), this.api.runChanges(this.runId(), { limit: 500 })]).subscribe({
            next: ([run, changes]) => {
                this.run.set(run);
                this.siblings.set(changes.changes);
                const change = changes.changes.find((c) => c.change_id === this.changeId()) ?? null;
                this.change.set(change);
                if (!change) {
                    this.error.set(`Change ${this.changeId()} is not part of sync ${this.runId()}.`);
                    this.loading.set(false);
                    return;
                }
                if (change.regulation_id == null) {
                    this.loading.set(false);
                    return;
                }
                if (change.review_status === 'quarantine') this.loadGuard(change.regulation_id);
                forkJoin([this.api.regulation(change.regulation_id), this.api.versions(change.regulation_id, true)]).subscribe({
                    next: ([reg, versions]) => {
                        this.regulation.set(reg);
                        this.versions.set(versions.versions);
                        this.loading.set(false);
                    },
                    error: () => {
                        // a withdrawn regulation may already be gone; the change row still tells the story
                        this.loading.set(false);
                    }
                });
            },
            error: (err) => {
                this.error.set(err?.error?.detail ?? err?.message ?? 'The crawler API did not answer.');
                this.loading.set(false);
            }
        });
    }

    /** The hold reason, read only for a held row; the page says when the route cannot be reached. */
    private loadGuard(regulationId: number): void {
        this.api.review(regulationId).subscribe({
            next: (r) => this.guard.set(r.guard),
            error: () => this.guardUnavailable.set(true)
        });
    }

    decide(decision: 'accepted' | 'rejected'): void {
        const change = this.change();
        if (!change || change.decision !== 'pending') return;
        this.deciding.set(true);
        this.api.decide(this.runId(), change.change_id, { decision, reviewed_by: this.reviewerName(), note: this.note || null }).subscribe({
            next: (res) => {
                this.deciding.set(false);
                this.change.set({ ...change, decision, reviewed_by: this.reviewerName(), reviewed_at: new Date().toISOString(), note: this.note || null });
                this.siblings.set(this.siblings().map((c) => (c.change_id === change.change_id ? { ...c, decision } : c)));
                this.toast.add({ severity: 'success', summary: decision === 'accepted' ? 'Accepted' : 'Rejected', detail: res.applied });
            },
            error: () => this.deciding.set(false)
        });
    }

    goNext(): void {
        const next = this.nextPending();
        if (next) this.router.navigate(['/regulatory/updates', this.runId(), 'changes', next.change_id]);
    }

    reviewerName(): string {
        return this.user.profile()?.name || this.user.profile()?.userId || 'reviewer';
    }
}
