import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '@/core/services/auth.service';
import { LoginService } from '@/core/services/login.service';

/** Login page: a signed-in user is sent into the app instead. */
export const guestGuard: CanActivateFn = async () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const login = inject(LoginService);
    await auth.whenRestored();
    return auth.isAuthenticated() ? router.parseUrl(login.homeUrl()) : true;
};
