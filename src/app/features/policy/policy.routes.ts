import { Routes } from '@angular/router';

/**
 * UC-108 policy module, ported from the UC-108 front end's `policy-compliance` feature
 * (docs/09-uc108-port.md). Every screen sits under PolicyShellComponent, which carries the check
 * bell and the check pop-ups. The API base is `/policyapi`, set inside the services.
 */
export const routes: Routes = [
    {
        path: '',
        loadComponent: () => import('./policy-shell.component').then((m) => m.PolicyShellComponent),
        children: [
            { path: '', redirectTo: 'home', pathMatch: 'full' },
            {
                path: 'home',
                data: { breadcrumb: 'Policy Home' },
                loadComponent: () => import('./pages/home/home.component').then((m) => m.HomeComponent)
            },
            {
                path: 'checks',
                data: { breadcrumb: 'Compliance Checks' },
                loadComponent: () => import('./pages/checks-hub/checks-hub.component').then((m) => m.ChecksHubComponent)
            },
            {
                path: 'library',
                data: { breadcrumb: 'Policies and Procedures' },
                loadComponent: () => import('./pages/library/library.component').then((m) => m.LibraryComponent)
            },
            {
                path: 'upload',
                data: { breadcrumb: 'Upload' },
                loadComponent: () => import('./pages/upload/upload.component').then((m) => m.UploadComponent)
            },
            {
                path: 'regulation-checks',
                data: { breadcrumb: 'Regulation checks' },
                children: [
                    { path: '', loadComponent: () => import('./regulation-checks/pages/checks/checks.component').then((m) => m.RegulationChecksComponent) },
                    { path: 'new', data: { breadcrumb: 'New check' }, loadComponent: () => import('./regulation-checks/pages/new-check/new-check.component').then((m) => m.NewRegulationCheckComponent) },
                    { path: 'bulk', data: { breadcrumb: 'Several regulations' }, loadComponent: () => import('./regulation-checks/pages/bulk/bulk.component').then((m) => m.BulkChecksComponent) },
                    { path: 'finding/:id', data: { breadcrumb: 'Finding' }, loadComponent: () => import('./regulation-checks/pages/finding/finding.component').then((m) => m.RegulationFindingComponent) },
                    { path: ':id', data: { breadcrumb: 'Check' }, loadComponent: () => import('./regulation-checks/pages/check/check.component').then((m) => m.RegulationCheckComponent) }
                ]
            },
            {
                path: 'policy-checks',
                data: { breadcrumb: 'Policy checks' },
                children: [
                    { path: '', loadComponent: () => import('./policy-checks/pages/checks/policy-checks.component').then((m) => m.PolicyChecksComponent) },
                    { path: 'new', data: { breadcrumb: 'New policy check' }, loadComponent: () => import('./policy-checks/pages/new-check/new-policy-check.component').then((m) => m.NewPolicyCheckComponent) },
                    { path: ':id', data: { breadcrumb: 'Policy check' }, loadComponent: () => import('./policy-checks/pages/check/policy-check.component').then((m) => m.PolicyCheckComponent) }
                ]
            },
            {
                path: 'ask',
                data: { breadcrumb: 'Ask the Library' },
                loadComponent: () => import('./pages/ask/ask.component').then((m) => m.AskComponent)
            },
            {
                path: 'configuration',
                data: { breadcrumb: 'Policy Configuration' },
                loadComponent: () => import('./pages/configuration/configuration.component').then((m) => m.ConfigurationComponent)
            },
            {
                path: 'library/:id',
                data: { breadcrumb: 'Document' },
                loadComponent: () => import('./pages/document/document.component').then((m) => m.DocumentComponent)
            }
        ]
    }
];
