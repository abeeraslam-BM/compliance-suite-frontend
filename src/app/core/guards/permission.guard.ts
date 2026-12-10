import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { AuthService } from '@/core/services/auth.service';

/**
 * Permission check for every route under the layout (`canActivateChild` on the layout route).
 * Put `data: { permission: PERMISSIONS.x }` on a route; a user without that code is sent to the
 * not-found page, which does not confirm the page exists. A route without `permission` is open to
 * every signed-in user. Convenience only: the gateway checks the same code on every call.
 */
export const permissionGuard: CanActivateChildFn = async (childRoute) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const permission = childRoute.data['permission'] as string | undefined;
    await auth.whenRestored();
    return auth.hasPermission(permission) ? true : router.parseUrl('/notfound');
};
