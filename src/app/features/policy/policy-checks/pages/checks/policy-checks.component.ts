import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, finalize, interval } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';
import { CurrentUserService } from '@/core/services/current-user.service';
import { PolicyCheckApiService } from '../../services/policy-check-api.service';
import { PolicyCheck } from '../../models/policy-check.model';
import { isRunning, statusText, statusTone } from '../../../regulation-checks/utils/regulation-check-display';

/** Every policy checked against its regulations (D81), newest first. */
@Component({
    selector: 'app-pc-policy-checks',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, IconFieldModule, InputIconModule, InputTextModule, TableModule, TagModule, ToggleSwitchModule, TooltipModule],
    templateUrl: './policy-checks.component.html'
})
export class PolicyChecksComponent implements OnInit, OnDestroy {
    private api = inject(PolicyCheckApiService);
    private router = inject(Router);
    private currentUser = inject(CurrentUserService);
    private poll?: Subscription;

    readonly statusText = statusText;
    readonly statusTone = statusTone;
    readonly isRunning = isRunning;

    checks: PolicyCheck[] = [];
    loading = true;
    search = '';
    showArchived = false;

    ngOnInit(): void {
        this.currentUser.load().subscribe();
        this.load();
        this.poll = interval(5000).subscribe(() => this.checks.some((c) => isRunning(c.status)) && this.load());
    }

    ngOnDestroy(): void {
        this.poll?.unsubscribe();
    }

    load(): void {
        this.api
            .checks(this.showArchived)
            .pipe(finalize(() => (this.loading = false)))
            .subscribe((c) => (this.checks = c));
    }

    get filtered(): PolicyCheck[] {
        const words = this.search.trim().toLowerCase();
        return this.checks.filter((c) => !words || `${c.policy} ${c.country} ${c.regulator_names}`.toLowerCase().includes(words));
    }

    get kpis() {
        return {
            checks: this.checks.length,
            problems: this.checks.reduce((n, c) => n + (c.summary?.findings ?? 0), 0),
            p1: this.checks.reduce((n, c) => n + (c.summary?.priority?.['P1'] ?? 0), 0),
            running: this.checks.filter((c) => isRunning(c.status)).length
        };
    }

    archive(check: PolicyCheck, event: Event): void {
        event.stopPropagation();
        const by = this.currentUser.profile()?.name ?? 'Unknown user';
        this.api.archive(check.check_id, by, this.showArchived).subscribe(() => this.load());
    }

    open(check: PolicyCheck): void {
        this.router.navigate(['/policy/policy-checks', check.check_id]);
    }

    newCheck(): void {
        this.router.navigate(['/policy/policy-checks/new']);
    }
}
