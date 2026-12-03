import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '@/core/services/auth.service';
import { LoginService } from '@/core/services/login.service';

/** Login page: a signed-in user is sent into the app instead. */
export const guestGuard: CanActivateFn = () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return auth.isAuthenticated() ? router.parseUrl(inject(LoginService).homeUrl()) : true;
};
