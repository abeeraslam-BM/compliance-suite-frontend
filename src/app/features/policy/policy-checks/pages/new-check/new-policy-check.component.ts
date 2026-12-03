import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime, finalize, switchMap, of, catchError } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { CurrentUserService } from '@/core/services/current-user.service';
import { PolicyCheckApiService } from '../../services/policy-check-api.service';
import { PolicyDocument, PolicyOptions, ScopePreview } from '../../models/policy-check.model';

/** Start a policy check: pick the policy, then its scope (country + regulators, D81). The saved scope is only
 *  pre-filled; the user reviews it and presses Start. */
@Component({
    selector: 'app-pc-new-policy-check',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterLink, ButtonModule, CheckboxModule, MultiSelectModule, SelectModule, TagModule],
    templateUrl: './new-policy-check.component.html'
})
export class NewPolicyCheckComponent implements OnInit {
    private api = inject(PolicyCheckApiService);
    private router = inject(Router);
    private route = inject(ActivatedRoute);
    private currentUser = inject(CurrentUserService);
    private scopeChanged = new Subject<void>();

    options: PolicyOptions | null = null;
    documentId: number | null = null;
    country: string | null = null;
    regulators: string[] = [];
    saved: PolicyOptions['saved_scope'] = null;
    preview: ScopePreview | null = null;
    picked: string[] = []; // the regulations ticked (all, on each new preview)
    previewing = false;
    starting = false;
    error: string | null = null;

    ngOnInit(): void {
        this.currentUser.load().subscribe();
        this.api.options().subscribe((o) => {
            this.options = o;
            const asked = Number(this.route.snapshot.queryParamMap.get('document')); // from a document or an upload
            if (asked && o.documents.some((d) => d.document_id === asked)) {
                this.documentId = asked;
                this.onDocument();
            }
        });
        this.scopeChanged
            .pipe(
                debounceTime(250),
                switchMap(() => {
                    if (!this.documentId || !this.country || !this.regulators.length) return of(null);
                    this.previewing = true;
                    return this.api.preview(this.documentId, this.country, this.regulators).pipe(
                        catchError((e) => {
                            this.error = e?.error?.detail ?? 'The scope could not be read.';
                            return of(null);
                        }),
                        finalize(() => (this.previewing = false))
                    );
                })
            )
            .subscribe((p) => {
                this.preview = p;
                this.picked = (p?.regulations ?? []).map((r) => r.check_id);
            });
    }

    get documents() {
        return (this.options?.documents ?? []).map((d) => ({ ...d, label: this.label(d) }));
    }

    label(d: PolicyDocument): string {
        return `${d.title}${d.version ? ` · v${d.version}` : ''}${d.status === 'draft' ? ' · draft' : ''}`;
    }

    get countries() {
        return (this.options?.countries ?? []).map((c) => ({ label: c.country, value: c.country }));
    }

    get regulatorOptions() {
        const c = this.options?.countries.find((x) => x.country === this.country);
        return (c?.regulators ?? []).map((r) => ({ label: r.name, value: r.code }));
    }

    get chosen(): PolicyDocument | undefined {
        return this.options?.documents.find((d) => d.document_id === this.documentId);
    }

    onDocument(): void {
        this.error = null;
        this.preview = null;
        this.saved = null;
        if (!this.documentId) return;
        this.api.options(this.documentId).subscribe((o) => {
            this.saved = o.saved_scope;
            if (o.saved_scope) {
                // pre-fill only: the user reviews and presses Start
                this.country = o.saved_scope.country;
                this.regulators = [...o.saved_scope.regulators];
            }
            this.scopeChanged.next();
        });
    }

    onCountry(): void {
        const allowed = new Set(this.regulatorOptions.map((r) => r.value));
        this.regulators = this.regulators.filter((r) => allowed.has(r));
        this.onScope();
    }

    onScope(): void {
        this.error = null;
        this.preview = null;
        this.scopeChanged.next();
    }

    get canStart(): boolean {
        return !!this.documentId && !!this.country && this.regulators.length > 0 && this.picked.length > 0 && !this.starting;
    }

    start(): void {
        if (!this.canStart) return;
        this.starting = true;
        this.error = null;
        const by = this.currentUser.profile()?.name ?? 'Unknown user';
        const all = this.picked.length === (this.preview?.regulations.length ?? 0);
        this.api
            .start(this.documentId!, this.country!, this.regulators, by, all ? undefined : this.picked)
            .pipe(finalize(() => (this.starting = false)))
            .subscribe({
                next: (r) => this.router.navigate(['/policy/policy-checks', r.check_id]),
                error: (e) => (this.error = e?.error?.detail ?? 'The check could not be started.')
            });
    }

    get pickedDuties(): number {
        return (this.preview?.regulations ?? []).filter((r) => this.picked.includes(r.check_id)).reduce((n, r) => n + r.duties, 0);
    }

    cancel(): void {
        this.router.navigate(['/policy/policy-checks']);
    }
}
