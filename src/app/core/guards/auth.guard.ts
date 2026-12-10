import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '@/core/services/auth.service';
import { LOGIN_URL } from '@/core/services/login.service';

/**
 * App routes: open when signed in, otherwise go to the login page, remembering the requested URL
 * so sign-in returns there.
 */
export const authGuard: CanActivateFn = async (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    await auth.whenRestored();
    if (auth.isAuthenticated()) return true;
    return router.createUrlTree([LOGIN_URL], state.url && state.url !== '/' ? { queryParams: { returnUrl: state.url } } : {});
};
