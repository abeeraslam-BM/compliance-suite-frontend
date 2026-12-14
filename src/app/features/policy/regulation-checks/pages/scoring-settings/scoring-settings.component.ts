import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '@/core/services/auth.service';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { CurrentUserService } from '@/core/services/current-user.service';
import { RegulationCheckApiService } from '../../services/regulation-check-api.service';
import { Recalculated, ScoringRules, ScoringSettings, ScoringVersion } from '../../models/regulation-check.model';

/** A6: the user sets what counts as severe and what is fixed first. Every save is kept with who and when. */
@Component({
    selector: 'app-pc-scoring-settings',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, InputNumberModule, InputTextModule, MessageModule, SelectModule, TableModule, TagModule, ToggleSwitchModule],
    templateUrl: './scoring-settings.component.html'
})
export class ScoringSettingsComponent implements OnInit {
    private api = inject(RegulationCheckApiService);
    readonly canEdit = inject(AuthService).hasPermission(PERMISSIONS.uc108ScoringEdit);
    private currentUser = inject(CurrentUserService);

    settings: ScoringSettings | null = null;
    rules: ScoringRules | null = null;
    history: ScoringVersion[] = [];
    note = '';
    saving = false;
    recalculating = false;
    confirmRecalc = false;
    error: string | null = null;
    saved: string | null = null;
    recalculated: Recalculated[] | null = null;

    readonly kinds = ['conflict', 'gap', 'missing_action', 'key_detail', 'unrated_detail', 'minor_detail', 'stricter'];

    get levelOptions() {
        return (this.settings?.levels ?? []).map((l) => ({ label: l, value: l }));
    }

    get levelOrOffOptions() {
        return [...this.levelOptions, { label: 'Off', value: 'off' }];
    }

    get changed(): boolean {
        return !!this.rules && !!this.settings && JSON.stringify(this.rules) !== JSON.stringify(this.settings.rules);
    }

    get isDefault(): boolean {
        return !!this.rules && !!this.settings && JSON.stringify(this.rules) === JSON.stringify(this.settings.defaults);
    }

    get recalcTotals() {
        const list = this.recalculated ?? [];
        return { checks: list.length, findings: list.reduce((n, c) => n + c.findings, 0), changed: list.reduce((n, c) => n + c.changed, 0) };
    }

    ngOnInit(): void {
        this.currentUser.load().subscribe();
        this.load();
    }

    load(): void {
        this.api.scoring().subscribe((s) => {
            this.settings = s;
            this.rules = structuredClone(s.rules);
        });
        this.api.scoringHistory().subscribe((h) => (this.history = h));
    }

    resetToDefaults(): void {
        if (this.settings) this.rules = structuredClone(this.settings.defaults);
    }

    save(): void {
        if (!this.rules) return;
        this.saving = true;
        this.error = this.saved = null;
        this.api
            .saveScoring(this.rules, this.by, this.note.trim() || undefined)
            .pipe(finalize(() => (this.saving = false)))
            .subscribe({
                next: (v) => {
                    this.saved = `Saved as version ${v.version}. New checks use it; recalculate to apply it to existing ones.`;
                    this.note = '';
                    this.load();
                },
                error: (e: HttpErrorResponse) => (this.error = this.problem(e))
            });
    }

    recalculate(): void {
        this.recalculating = true;
        this.error = null;
        this.api
            .recalculate(this.by)
            .pipe(finalize(() => ((this.recalculating = false), (this.confirmRecalc = false))))
            .subscribe({ next: (r) => (this.recalculated = r.checks), error: (e: HttpErrorResponse) => (this.error = this.problem(e)) });
    }

    /** One line per version, for the history list. */
    summary(r: ScoringRules): string {
        const s = r.severity;
        const p = r.priority;
        return (
            `Conflict ${s['conflict']} · Gap ${s['gap']} · Missing action ${s['missing_action']} · Key detail ${s['key_detail']} · ` +
            `Minor ${s['minor_detail']} · Stricter ${s['stricter']} · Penalty → ${r.penalty_raises_to} · ` +
            `P1: ${p.p1_level} or ≤${p.p1_days} d` +
            (p.overdue_counts ? ` or overdue${p.overdue_within_days != null ? ` ≤${p.overdue_within_days} d` : ''}` : '') +
            ` · P2: ${p.p2_level} or ≤${p.p2_days} d`
        );
    }

    private get by(): string {
        return this.currentUser.profile()?.name ?? 'Unknown user';
    }

    private problem(e: HttpErrorResponse): string {
        const d = e.error?.detail;
        if (d?.errors) return d.errors.map((x: { field: string; message: string }) => `${x.field}: ${x.message}`).join('; ');
        return typeof d === 'string' ? d : e.message;
    }
}
