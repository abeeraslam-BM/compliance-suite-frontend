import { Routes } from '@angular/router';
import { PERMISSIONS } from '@/core/models/app-user.model';

/**
 * UC-15 compliance analysis, against the UC-15 service on `/uc15api` (services/uc15-api.service.ts).
 * Each entry carries its breadcrumb and permission. `:jobId` comes last so the named paths match first.
 */
export const routes: Routes = [
    { path: '', redirectTo: 'queue', pathMatch: 'full' },
    {
        path: 'queue',
        data: { breadcrumb: 'Analysis Queue', permission: PERMISSIONS.uc15AnalysisView },
        loadComponent: () => import('./pages/queue/analysis-queue.component').then((m) => m.AnalysisQueueComponent)
    },
    {
        path: 'new',
        data: { breadcrumb: 'New Analysis', permission: PERMISSIONS.uc15AnalysisAdd },
        loadComponent: () => import('./pages/new-analysis/new-analysis.component').then((m) => m.NewAnalysisComponent)
    },
    {
        path: 'requirements',
        data: { breadcrumb: 'Requirement Register', permission: PERMISSIONS.uc15AnalysisView },
        loadComponent: () => import('./pages/requirement-register/requirement-register.component').then((m) => m.RequirementRegisterComponent)
    },
    {
        path: 'activities',
        data: { breadcrumb: 'Activity Register', permission: PERMISSIONS.uc15AnalysisView },
        loadComponent: () => import('./pages/activity-register/activity-register.component').then((m) => m.ActivityRegisterComponent)
    },
    {
        path: ':jobId',
        data: { breadcrumb: 'Analysis', permission: PERMISSIONS.uc15AnalysisView },
        loadComponent: () => import('./pages/detail/analysis-detail.component').then((m) => m.AnalysisDetailComponent)
    }
];
