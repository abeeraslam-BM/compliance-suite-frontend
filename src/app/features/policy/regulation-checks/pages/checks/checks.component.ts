import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { AuthService } from '@/core/services/auth.service';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, finalize, interval } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';
import { CurrentUserService } from '@/core/services/current-user.service';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { RegulationCheckApiService } from '../../services/regulation-check-api.service';
import { CheckStatus, RegulationCheck, Regulator, Uc2InboxItem } from '../../models/regulation-check.model';
import { isRunning, statusText, statusTone } from '../../utils/regulation-check-display';

interface RegulationRow {
    latest: RegulationCheck;
    earlier: RegulationCheck[];
}

interface RegulatorGroup {
    name: string;
    regulations: RegulationRow[];
    toFix: number;
}

interface CountryGroup {
    name: string;
    regulators: RegulatorGroup[];
    regulations: number;
    toFix: number;
}

const NO_COUNTRY = 'Country not set';

/** Screen 1: every regulation checked, as country, then regulator, then regulation. Repeat runs sit under the newest one. */
@Component({
    selector: 'app-pc-regulation-checks',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, IconFieldModule, InputIconModule, InputTextModule, SelectModule, TagModule, ToggleSwitchModule, TooltipModule],
    templateUrl: './checks.component.html'
})
export class RegulationChecksComponent implements OnInit, OnDestroy {
    private api = inject(RegulationCheckApiService);
    readonly canEditInbox = inject(AuthService).hasPermission(PERMISSIONS.uc108InboxEdit);
    private router = inject(Router);
    private currentUser = inject(CurrentUserService);
    private poll?: Subscription;

    readonly statusText = statusText;
    readonly statusTone = statusTone;
    readonly isRunning = isRunning;
    readonly statusOptions = (Object.keys(statusText) as CheckStatus[]).map((value) => ({ label: statusText[value], value }));

    checks: RegulationCheck[] = [];
    loading = true;
    search = '';
    status: CheckStatus | null = null;
    /** D78: archived checks are hidden; this shows them (with Restore) instead. */
    showArchived = false;
    /** Regulations whose version history is open. */
    opened = new Set<string>();
    closed = new Set<string>();
    private countryOf = new Map<string, string>();

    /** D127: the "New in the regulatory library" list. */
    inbox: Uc2InboxItem[] = [];
    inboxBusy = false;
    watchHours = 24;

    ngOnInit(): void {
        this.currentUser.load().subscribe();
        this.load();
        this.api.uc2Inbox().subscribe({ next: (r) => ((this.inbox = r.items), (this.watchHours = r.watch_hours)), error: () => (this.inbox = []) });
        this.api.regulators().subscribe((list: Regulator[]) => {
            list.forEach((r) => {
                if (r.country) {
                    this.countryOf.set(r.name.toLowerCase(), r.country);
                    this.countryOf.set(r.code.toLowerCase(), r.country);
                }
            });
        });
        // running checks move on their own: refresh every 5 s while any is running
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

    toggleVersions(check: RegulationCheck, event: Event): void {
        event.stopPropagation();
        this.opened.has(check.check_id) ? this.opened.delete(check.check_id) : this.opened.add(check.check_id);
    }

    openId(checkId: string, event: Event): void {
        event.stopPropagation();
        this.router.navigate(['/policy/regulation-checks', checkId]);
    }

    archive(check: RegulationCheck, event: Event): void {
        event.stopPropagation();
        const by = this.currentUser.profile()?.name ?? 'Unknown user';
        this.api.archive(check.check_id, by, this.showArchived).subscribe(() => this.load());
    }

    get filtered(): RegulationCheck[] {
        const words = this.search.trim().toLowerCase();
        return this.checks.filter((c) => (!this.status || c.status === this.status) && (!words || `${c.title} ${c.regulator} ${c.source}`.toLowerCase().includes(words)));
    }

    /** A regulation is its title under its regulator; the newest run stands for it. */
    private rows(checks: RegulationCheck[]): RegulationRow[] {
        const byTitle = new Map<string, RegulationCheck[]>();
        checks.forEach((c) => {
            const key = `${c.regulator}|${c.title}`.toLowerCase();
            byTitle.set(key, [...(byTitle.get(key) ?? []), c]);
        });
        return [...byTitle.values()].map((list) => {
            const [latest, ...earlier] = [...list].sort((x, y) => y.created_at.localeCompare(x.created_at));
            return { latest, earlier };
        });
    }

    get countries(): CountryGroup[] {
        const tree = new Map<string, Map<string, RegulationRow[]>>();
        this.rows(this.filtered).forEach((row) => {
            const regulator = row.latest.regulator || 'Regulator not set';
            const country = this.countryOf.get(regulator.toLowerCase()) ?? NO_COUNTRY;
            const regulators = tree.get(country) ?? new Map<string, RegulationRow[]>();
            regulators.set(regulator, [...(regulators.get(regulator) ?? []), row]);
            tree.set(country, regulators);
        });
        return [...tree.entries()]
            .sort(([a], [b]) => (a === NO_COUNTRY ? 1 : b === NO_COUNTRY ? -1 : a.localeCompare(b)))
            .map(([name, regulators]) => {
                const groups = [...regulators.entries()]
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([regulator, regulations]) => ({
                        name: regulator,
                        regulations: regulations.sort((x, y) => x.latest.title.localeCompare(y.latest.title)),
                        toFix: regulations.reduce((n, r) => n + r.latest.counts.to_fix, 0)
                    }));
                return { name, regulators: groups, regulations: groups.reduce((n, g) => n + g.regulations.length, 0), toFix: groups.reduce((n, g) => n + g.toFix, 0) };
            });
    }

    get regulationCount(): number {
        return this.rows(this.filtered).length;
    }

    toggle(key: string): void {
        this.closed.has(key) ? this.closed.delete(key) : this.closed.add(key);
    }

    get kpis() {
        const latest = this.rows(this.checks).map((r) => r.latest);
        return {
            checks: latest.length,
            toFix: latest.reduce((n, c) => n + c.counts.to_fix, 0),
            p1: latest.reduce((n, c) => n + c.counts.p1, 0),
            running: this.checks.filter((c) => isRunning(c.status)).length
        };
    }

    open(check: RegulationCheck): void {
        this.router.navigate(['/policy/regulation-checks', check.check_id]);
    }

    newCheck(): void {
        this.router.navigate(['/policy/regulation-checks/new']);
    }

    /** New check with the library regulation picked (and, when changed, the last check's policies ticked). */
    startFromInbox(i: Uc2InboxItem): void {
        this.router.navigate(['/policy/regulation-checks/new'], {
            queryParams: { uc2: i.rule_id, title: i.title, docs: i.documents?.length ? i.documents.join(',') : null }
        });
    }

    dismiss(i: Uc2InboxItem): void {
        this.inboxBusy = true;
        this.api
            .uc2InboxDismiss(i.inbox_id, this.currentUser.profile()?.name ?? 'Unknown user')
            .pipe(finalize(() => (this.inboxBusy = false)))
            .subscribe((r) => (this.inbox = r.items));
    }

    lookNow(): void {
        this.inboxBusy = true;
        this.api
            .uc2InboxRefresh()
            .pipe(finalize(() => (this.inboxBusy = false)))
            .subscribe({ next: (r) => (this.inbox = r.items), error: () => {} });
    }

    bulk(): void {
        this.router.navigate(['/policy/regulation-checks/bulk']);
    }
}
