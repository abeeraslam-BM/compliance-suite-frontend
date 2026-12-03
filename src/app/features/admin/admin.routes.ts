import { Routes } from '@angular/router';
import { PERMISSIONS } from '@/core/models/app-user.model';

/**
 * Administration of the standalone system. Each entry carries the suite permission it needs
 * (checked by the permission guard). Users and Roles runs against the identity service's
 * `/auth/admin` routes; Application Settings points to where each module keeps its settings;
 * Service Health probes the three services (docs/10-admin.md).
 */
export const routes: Routes = [
    { path: '', redirectTo: 'users', pathMatch: 'full' },
    {
        path: 'users',
        data: { breadcrumb: 'Users and Roles', permission: PERMISSIONS.usersView },
        loadComponent: () => import('@/features/admin/users/users-roles.component').then((m) => m.UsersRolesComponent)
    },
    {
        path: 'settings',
        data: { breadcrumb: 'Application Settings', permission: PERMISSIONS.settingsEdit },
        loadComponent: () => import('@/features/admin/settings/application-settings.component').then((m) => m.ApplicationSettingsComponent)
    },
    {
        path: 'health',
        data: { breadcrumb: 'Service Health', permission: PERMISSIONS.healthView },
        loadComponent: () => import('@/features/admin/health/service-health.component').then((m) => m.ServiceHealthComponent)
    }
];
