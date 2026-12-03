import { Component, OnInit, inject, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { CurrentUserService } from '@/core/services/current-user.service';
import { ComplianceApiService } from '../services/compliance-api.service';
import { PolicyCheckApiService } from '../policy-checks/services/policy-check-api.service';
import { ScopePreview } from '../policy-checks/models/policy-check.model';
import { CheckSuggestions } from '../models/library.model';
import { BASE } from '../utils/display';

/** D108: after Publish, "Check it now?". Regulators come pre-ticked from this policy's saved scope, else from the
 *  regulators whose checks read documents of the same department; the user changes them and starts, or skips. */
@Component({
    selector: 'app-check-now',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, CheckboxModule, MessageModule, SelectModule],
    template: `
        <div class="text-lg font-semibold text-surface-900 dark:text-surface-0 mb-1">Check it against the regulations now?</div>
        <p class="text-sm text-surface-500 mt-0 mb-4">It runs in the background, usually 10 to 20 minutes. You can leave; a pop-up and the bell tell you when it is ready.</p>
        @if (!options) {
            <div class="text-sm text-surface-500"><i class="pi pi-spin pi-spinner mr-2"></i>Finding the regulations that apply…</div>
        } @else {
            <div class="flex flex-wrap items-center gap-3 mb-3">
                <label for="check-country" class="text-sm font-medium">Country</label>
                <p-select inputId="check-country" [options]="countryNames" [(ngModel)]="country" (ngModelChange)="countryChanged()" appendTo="body" styleClass="min-w-48" />
                @if (reason) {
                    <span class="text-xs text-surface-500">{{ reason }}</span>
                }
            </div>
            <fieldset class="border border-surface-200 dark:border-surface-700 rounded-lg p-3 m-0 mb-3">
                <legend class="text-sm font-medium px-1">Regulators</legend>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
                    @for (r of regulatorsOf(country); track r.code) {
                        <label class="flex items-center gap-2 text-sm cursor-pointer min-h-8">
                            <p-checkbox [inputId]="'reg-' + r.code" [value]="r.code" [(ngModel)]="chosen" (ngModelChange)="refresh()" />
                            <span>{{ r.name }}</span>
                            @if (suggested.has(r.code)) {
                                <span class="text-xs text-primary">suggested</span>
                            }
                        </label>
                    }
                </div>
            </fieldset>
            @if (preview) {
                <div class="text-sm mb-3">
                    @if (preview.regulations.length) {
                        <span class="font-medium">{{ preview.regulations.length }} regulation{{ preview.regulations.length === 1 ? '' : 's' }}, {{ preview.duties | number }} obligations:</span>
                        <span class="text-surface-500"> {{ regulationNames }}</span>
                    } @else {
                        <span class="text-surface-500">These regulators have no checked regulation yet; check a regulation first (Checks › New check).</span>
                    }
                </div>
            }
            @if (error) {
                <p-message severity="error" [text]="error" styleClass="w-full mb-3" />
            }
            <div class="flex flex-wrap gap-2">
                <p-button [label]="'Start check' + (preview?.regulations?.length ? ' (' + preview!.regulations.length + ' regulations)' : '')" icon="pi pi-play" [disabled]="!canStart" [loading]="starting" (onClick)="start()" />
                <p-button label="Not now" severity="secondary" [outlined]="true" (onClick)="skip.emit()" />
            </div>
            <div class="text-xs text-surface-500 mt-2">Not now: the document stays published and shows "Never checked" on Home and in the Library.</div>
        }
    `
})
export class CheckNowComponent implements OnInit {
    private api = inject(ComplianceApiService);
    private policyApi = inject(PolicyCheckApiService);
    private currentUser = inject(CurrentUserService);
    private router = inject(Router);

    readonly documentId = input.required<number>();
    readonly skip = output<void>();

    options: CheckSuggestions | null = null;
    country: string | null = null;
    chosen: string[] = [];
    suggested = new Set<string>();
    reason = '';
    preview: ScopePreview | null = null;
    starting = false;
    error: string | null = null;

    ngOnInit(): void {
        this.api.checkSuggestions(this.documentId()).subscribe({
            next: (o) => {
                this.options = o;
                this.suggested = new Set(o.suggested);
                const pick = o.saved_scope?.regulators ?? o.suggested;
                this.reason = o.saved_scope ? 'As this policy was checked before' : o.suggested.length ? `Regulators already checked against ${o.department} documents` : '';
                this.country = o.saved_scope?.country ?? o.countries.find((c) => c.regulators.some((r) => pick.includes(r.code)))?.country ?? o.countries[0]?.country ?? null;
                this.chosen = pick.filter((code) => this.regulatorsOf(this.country).some((r) => r.code === code));
                this.refresh();
            },
            error: () => (this.options = { saved_scope: null, suggested: [], countries: [], department: null })
        });
    }

    get countryNames(): string[] {
        return (this.options?.countries ?? []).map((c) => c.country);
    }

    regulatorsOf(country: string | null) {
        return this.options?.countries.find((c) => c.country === country)?.regulators ?? [];
    }

    get regulationNames(): string {
        return (this.preview?.regulations ?? []).map((r) => r.title).join('; ');
    }

    countryChanged(): void {
        this.chosen = [];
        this.preview = null;
    }

    refresh(): void {
        this.preview = null;
        if (!this.country || !this.chosen.length) return;
        this.policyApi.preview(this.documentId(), this.country, this.chosen).subscribe({
            next: (p) => (this.preview = p),
            error: () => (this.preview = { regulations: [], duties: 0 })
        });
    }

    get canStart(): boolean {
        return !!this.country && this.chosen.length > 0 && !!this.preview?.regulations.length && !this.starting;
    }

    start(): void {
        if (!this.canStart) return;
        this.starting = true;
        this.error = null;
        const by = this.currentUser.profile()?.name ?? 'Unknown user';
        this.policyApi
            .start(this.documentId(), this.country!, this.chosen, by)
            .pipe(finalize(() => (this.starting = false)))
            .subscribe({
                next: (r) => this.router.navigate([BASE, 'policy-checks', r.check_id]),
                error: (e) => (this.error = e?.error?.detail ?? 'The check could not be started.')
            });
    }
}
