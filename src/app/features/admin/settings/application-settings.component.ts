import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';

/** One settings area of the suite: which service holds it and where it is edited. */
interface SettingsArea {
    title: string;
    service: string;
    holds: string;
    state: 'editable' | 'preference' | 'none';
    stateLabel: string;
    route: string | null;
    routeLabel: string | null;
}

/**
 * Application Settings: where each module's settings live. Only the policy API has a settings
 * route today (its Configuration screen); the crawler API and the identity service have none, so
 * this page says so instead of showing fields that would save nowhere.
 */
@Component({
    selector: 'app-application-settings',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, TagModule],
    templateUrl: './application-settings.component.html'
})
export class ApplicationSettingsComponent {
    readonly areas: SettingsArea[] = [
        {
            title: 'Policy Compliance',
            service: 'policy API, /policyapi/settings',
            holds: 'Language models and spend limits, organisation details, review reminders, alerts. Every change is versioned by the service.',
            state: 'editable',
            stateLabel: 'Editable',
            route: '/policy/configuration',
            routeLabel: 'Open Policy Configuration'
        },
        {
            title: 'Regulatory Library',
            service: 'crawler API',
            holds: 'Which regulators a sync covers and when it runs. The schedule is saved on the crawler API (since CHG-034); the chosen country and regulators stay in the browser, as the API has no settings route for them.',
            state: 'preference',
            stateLabel: 'Browser preference',
            route: '/regulatory/sync',
            routeLabel: 'Open Sync Configuration'
        },
        {
            title: 'Users and roles',
            service: 'identity service, /auth/admin',
            holds: 'Accounts, their roles and passwords. Role bundles and the permission list are seeded by the service; there is no route to edit a role yet.',
            state: 'editable',
            stateLabel: 'Editable',
            route: '/admin/users',
            routeLabel: 'Open Users and Roles'
        },
        {
            title: 'Services and connections',
            service: 'suite gateway',
            holds: 'The identity service, the crawler API, the analysis API and the policy API are reached through the suite gateway at /auth, /crawlerapi, /uc15api and /policyapi. The gateway checks the sign-in and the permission on every call; the services\' addresses are set in its configuration, not in the browser.',
            state: 'none',
            stateLabel: 'Set per deployment',
            route: '/admin/health',
            routeLabel: 'Open Service Health'
        }
    ];

    severity(state: SettingsArea['state']): 'success' | 'warn' | 'secondary' {
        return state === 'editable' ? 'success' : state === 'preference' ? 'warn' : 'secondary';
    }
}
