import { Routes } from '@angular/router';
import { AppLayout } from '@/layout/components/app.layout';
import { authGuard } from '@/core/guards/auth.guard';
import { guestGuard } from '@/core/guards/guest.guard';
import { homeGuard } from '@/core/guards/home.guard';
import { permissionGuard } from '@/core/guards/permission.guard';
import { PERMISSIONS } from '@/core/models/app-user.model';

/**
 * Top-level routes of the standalone system. `/login` is public (not under `/auth`, which the
 * gateway reserves for the identity service); everything under the layout needs a sign-in, and
 * every route with `data.permission` is checked by the permission guard. One lazy entry per
 * feature folder; the `breadcrumb` is the first crumb of each module and matches the group label
 * in `core/config/menu.ts`.
 */
export const appRoutes: Routes = [
    {
        path: 'login',
        canActivate: [guestGuard],
        loadComponent: () => import('@/pages/auth/components/login/login.component').then((m) => m.LoginComponent)
    },
    {
        path: '',
        component: AppLayout,
        canActivate: [authGuard],
        canActivateChild: [permissionGuard],
        children: [
            { path: '', pathMatch: 'full', canActivate: [homeGuard], children: [] },
            {
                path: 'overview',
                data: { permission: PERMISSIONS.overviewView },
                loadChildren: () => import('@/features/overview/overview.routes').then((m) => m.routes)
            },
            {
                path: 'regulatory',
                data: { breadcrumb: 'Compliance', permission: PERMISSIONS.uc2LibraryView },
                loadChildren: () => import('@/features/regulatory-library/regulatory-library.routes').then((m) => m.routes)
            },
            {
                path: 'analysis',
                data: { breadcrumb: 'Compliance Analysis', permission: PERMISSIONS.uc15AnalysisView },
                loadChildren: () => import('@/features/analysis/analysis.routes').then((m) => m.routes)
            },
            {
                path: 'policy',
                data: { breadcrumb: 'Policy and Procedure', permission: PERMISSIONS.uc108PolicyView },
                loadChildren: () => import('@/features/policy/policy.routes').then((m) => m.routes)
            },
            {
                path: 'admin',
                data: { breadcrumb: 'Administration' },
                loadChildren: () => import('@/features/admin/admin.routes').then((m) => m.routes)
            },
            {
                path: 'user-settings',
                data: { breadcrumb: 'User Settings', placeholder: 'Theme, layout and personal preferences.' },
                loadComponent: () => import('@/shared/components/placeholder-page/placeholder-page.component').then((m) => m.PlaceholderPageComponent)
            }
        ]
    },
    {
        path: 'notfound',
        loadComponent: () => import('@/pages/notfound/notfound').then((c) => c.Notfound)
    },
    { path: '**', redirectTo: '/notfound' }
];
