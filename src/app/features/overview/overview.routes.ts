import { Routes } from '@angular/router';

/** Home dashboard: counts and recent activity from the regulatory library; the other modules' tiles are placeholders until connected. */
export const routes: Routes = [
    {
        path: '',
        data: { breadcrumb: 'Overview' },
        loadComponent: () => import('./overview.component').then((m) => m.OverviewComponent)
    }
];
