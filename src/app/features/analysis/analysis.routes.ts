import { Routes } from '@angular/router';
import { PERMISSIONS } from '@/core/models/app-user.model';

const placeholder = () => import('@/shared/components/placeholder-page/placeholder-page.component').then((m) => m.PlaceholderPageComponent);

/**
 * UC-15 compliance analysis, against the UC-15 service on `/uc15api` (services/uc15-api.service.ts).
 * Each entry keeps the breadcrumb and permission the real page will have; a placeholder stands in
 * until the page is built. `:jobId` comes last so the named paths match first.
 */
export const routes: Routes = [
    { path: '', redirectTo: 'queue', pathMatch: 'full' },
    {
        path: 'queue',
        data: { breadcrumb: 'Analysis Queue', permission: PERMISSIONS.uc15AnalysisView, placeholder: 'Your analyses with their state and progress; cancel, archive and restore; start a new analysis.' },
        loadComponent: placeholder
    },
    {
        path: 'new',
        data: { breadcrumb: 'New Analysis', permission: PERMISSIONS.uc15AnalysisAdd, placeholder: 'Start an analysis from a library regulation or from PDF or Word files.' },
        loadComponent: placeholder
    },
    {
        path: 'requirements',
        data: { breadcrumb: 'Requirement Register', permission: PERMISSIONS.uc15AnalysisView, placeholder: 'Requirements extracted from every analysed regulation, with filters and export.' },
        loadComponent: placeholder
    },
    {
        path: 'activities',
        data: { breadcrumb: 'Activity Register', permission: PERMISSIONS.uc15AnalysisView, placeholder: 'Activities derived from the requirements, with filters and export.' },
        loadComponent: placeholder
    },
    {
        path: ':jobId',
        data: { breadcrumb: 'Analysis', permission: PERMISSIONS.uc15AnalysisView, placeholder: 'One analysis: requirements, activities, flags, sections and export.' },
        loadComponent: placeholder
    }
];
