import { PERMISSIONS } from '@/core/models/app-user.model';
import { Routes } from '@angular/router';

export const routes: Routes = [
    { path: '', redirectTo: 'library', pathMatch: 'full' },
    {
        path: 'library',
        data: { breadcrumb: 'Compliance Library' },
        loadComponent: () => import('./pages/library/library.component').then((m) => m.LibraryComponent)
    },
    {
        path: 'library/new',
        data: { breadcrumb: 'Add regulation', permission: PERMISSIONS.uc2RegulationAdd },
        loadComponent: () => import('./pages/regulation/regulation-form.component').then((m) => m.RegulationFormComponent)
    },
    {
        path: 'library/browse/:categoryId',
        data: { breadcrumb: 'Library Details' },
        loadComponent: () => import('./pages/library/library-browse.component').then((m) => m.LibraryBrowseComponent)
    },
    {
        path: 'library/:id',
        data: { breadcrumb: 'Regulation' },
        loadComponent: () => import('./pages/regulation/regulation-detail.component').then((m) => m.RegulationDetailComponent)
    },
    {
        path: 'rules',
        data: { breadcrumb: 'Compliance Rule List' },
        loadComponent: () => import('./pages/rules/rule-list.component').then((m) => m.RuleListComponent)
    },
    {
        path: 'updates',
        data: { breadcrumb: 'Regulatory Update Review' },
        children: [
            { path: '', loadComponent: () => import('./pages/updates/update-queue.component').then((m) => m.UpdateQueueComponent) },
            {
                path: ':runId/changes/:changeId',
                data: { breadcrumb: 'Review' },
                loadComponent: () => import('./pages/updates/change-review.component').then((m) => m.ChangeReviewComponent)
            }
        ]
    },
    {
        path: 'monitoring',
        data: { breadcrumb: 'Regulator Monitoring' },
        loadComponent: () => import('./pages/monitoring/monitoring.component').then((m) => m.MonitoringComponent)
    },
    {
        path: 'sync',
        data: { breadcrumb: 'Sync Configuration' },
        loadComponent: () => import('./pages/sync/sync-config.component').then((m) => m.SyncConfigComponent)
    }
];
