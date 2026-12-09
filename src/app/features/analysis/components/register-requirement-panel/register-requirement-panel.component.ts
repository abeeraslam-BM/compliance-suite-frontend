import { Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DrawerModule } from 'primeng/drawer';
import { TagModule } from 'primeng/tag';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { AuthService } from '@/core/services/auth.service';
import { RegisterRequirement } from '../../models/analysis.model';
import { Uc15ApiService } from '../../services/uc15-api.service';
import { dispositionLabel, dispositionSeverity, fmtDate, prioritySeverity } from '../../utils/analysis-display';
import { uc15ErrorText } from '../../utils/uc15-errors';

/**
 * One requirement from the register (GET /v1/register/requirements/{id}) in a side panel: its fields,
 * its regulation and the version it came in, and its current activities. At the bottom, "Open analysis"
 * when the signed-in person has analysed the regulation (`job_id`), else "Analyse" for a library
 * regulation and people with UC15.ANALYSIS:ADD. The register keeps no source text; the analysis has it.
 * Used by the Requirement Register, the Activity Register and the library Requirements tab.
 */
@Component({
    selector: 'app-register-requirement-panel',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, DrawerModule, TagModule],
    templateUrl: './register-requirement-panel.component.html'
})
export class RegisterRequirementPanelComponent {
    private api = inject(Uc15ApiService);

    /** The requirement to show; the panel reads it each time it opens or the id changes. */
    readonly requirementId = input<number | null>(null);
    readonly visible = model(false);

    readonly canAdd = inject(AuthService).hasPermission(PERMISSIONS.uc15AnalysisAdd);

    readonly detail = signal<RegisterRequirement | null>(null);
    readonly loading = signal(false);
    readonly error = signal<string | null>(null);

    readonly dispositionLabel = dispositionLabel;
    readonly dispositionSeverity = dispositionSeverity;
    readonly prioritySeverity = prioritySeverity;
    readonly fmtDate = fmtDate;

    private sub: Subscription | null = null;

    constructor() {
        effect(() => {
            const id = this.requirementId();
            const open = this.visible();
            if (open && id != null) untracked(() => this.load(id));
        });
    }

    load(id: number): void {
        if (this.detail()?.requirement_id === id && !this.error()) return;
        this.sub?.unsubscribe();
        this.detail.set(null);
        this.error.set(null);
        this.loading.set(true);
        this.sub = this.api.registerRequirement(id, { quiet: true }).subscribe({
            next: (d) => {
                this.detail.set(d);
                this.loading.set(false);
            },
            error: (err) => {
                this.loading.set(false);
                this.error.set(uc15ErrorText(err));
            }
        });
    }

    /** "a; b; c" as the register keeps an activity's evidence. */
    evidence(text: string | null | undefined): string[] {
        return (text ?? '')
            .split(';')
            .map((e) => e.trim())
            .filter(Boolean);
    }
}
