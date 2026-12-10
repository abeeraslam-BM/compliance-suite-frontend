import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '@/core/services/auth.service';
import { LoginService } from '@/core/services/login.service';

/** The empty path: go to the first page the user may open (`LoginService.homeUrl()`). */
export const homeGuard: CanActivateFn = async () => {
    const router = inject(Router);
    const login = inject(LoginService);
    await inject(AuthService).whenRestored();
    return router.parseUrl(login.homeUrl());
};
