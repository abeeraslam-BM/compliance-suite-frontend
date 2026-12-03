import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { RegulationChecksComponent } from '../../regulation-checks/pages/checks/checks.component';
import { PolicyChecksComponent } from '../../policy-checks/pages/checks/policy-checks.component';

/** D108: one "Checks" page; regulation → policies and policy → regulations are its two tabs. */
@Component({
    selector: 'app-pc-checks-hub',
    standalone: true,
    imports: [CommonModule, RegulationChecksComponent, PolicyChecksComponent],
    template: `
        <div class="flex gap-1 mb-3 border-b border-surface-200 dark:border-surface-700 overflow-x-auto" role="tablist">
            @for (t of tabs; track t.key) {
                <button
                    type="button"
                    role="tab"
                    [attr.aria-selected]="tab() === t.key"
                    (click)="pick(t.key)"
                    class="px-4 py-3 text-sm whitespace-nowrap bg-transparent border-0 border-b-2 cursor-pointer"
                    [ngClass]="tab() === t.key ? 'border-primary text-primary font-semibold' : 'border-transparent text-surface-600 dark:text-surface-300 hover:text-primary'"
                >
                    <i class="pi mr-2" [ngClass]="t.icon"></i>{{ t.label }}
                </button>
            }
        </div>
        @if (tab() === 'policy') {
            <app-pc-policy-checks />
        } @else {
            <app-pc-regulation-checks />
        }
    `
})
export class ChecksHubComponent {
    private route = inject(ActivatedRoute);
    private router = inject(Router);

    readonly tabs = [
        { key: 'regulation', label: 'Regulation → policies', icon: 'pi-verified' },
        { key: 'policy', label: 'Policy → regulations', icon: 'pi-file-check' }
    ];
    readonly tab = toSignal(this.route.queryParamMap.pipe(map((q) => (q.get('tab') === 'policy' ? 'policy' : 'regulation'))), { initialValue: 'regulation' });

    pick(key: string): void {
        this.router.navigate([], { relativeTo: this.route, queryParams: { tab: key === 'policy' ? 'policy' : null }, queryParamsHandling: 'merge' });
    }
}
