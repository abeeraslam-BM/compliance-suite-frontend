import { Routes } from '@angular/router';
import { PERMISSIONS } from '@/core/models/app-user.model';

const placeholder = () => import('@/shared/components/placeholder-page/placeholder-page.component').then((m) => m.PlaceholderPageComponent);

/**
 * UC-15 compliance analysis, against the UC-15 service on `/uc15api`. Placeholders until
 * phase 2; each entry keeps the breadcrumb and role the real page will have.
 */
export const routes: Routes = [
    { path: '', redirectTo: 'queue', pathMatch: 'full' },
    {
        path: 'queue',

        data: { breadcrumb: 'Analysis Queue', permission: PERMISSIONS.uc15AnalysisView, placeholder: 'Regulations with their analysis status, start analysis and batch progress.' },
        loadComponent: placeholder
    },
    {
        path: 'requirements',
        data: { breadcrumb: 'Requirement Register', placeholder: 'Requirements extracted from every analysed regulation, with filters and export.' },
        loadComponent: placeholder
    },
    {
        path: 'activities',
        data: { breadcrumb: 'Activity Register', placeholder: 'Activities derived from the requirements, with filters and export.' },
        loadComponent: placeholder
    }
];
