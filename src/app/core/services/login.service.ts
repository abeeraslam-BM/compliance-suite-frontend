import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { CurrentUserService } from './current-user.service';
import { MENU } from '@/core/config/menu';
import { MenuService } from '@/layout/service/app.menu.service';

export const LOGIN_URL = '/login';
const PREFERRED_HOME = '/regulatory/library';

/**
 * Sign-out and landing-page navigation for the shell. The topbar and the idle service call this;
 * the name and the two public methods are the ones the layout components expect.
 */
@Injectable({ providedIn: 'root' })
export class LoginService {
    private auth = inject(AuthService);
    private currentUser = inject(CurrentUserService);
    private menu = inject(MenuService);
    private router = inject(Router);

    /** Ends the sign-in at the identity service, then shows the login page. */
    logout(): void {
        this.auth.logout().subscribe(() => {
            this.currentUser.clear();
            this.menu.clear();
            this.router.navigateByUrl(LOGIN_URL);
        });
    }

    showDashboards(): void {
        this.router.navigateByUrl(this.homeUrl());
    }

    /**
     * Where a signed-in user lands: the Compliance Library when they may open it, otherwise the
     * first menu entry they hold the permission for. An Administrator, who holds no compliance
     * permission, lands on Users and Roles.
     */
    homeUrl(): string {
        const preferred = MENU.find((row) => row.route === PREFERRED_HOME);
        if (preferred && this.auth.hasPermission(preferred.permission)) return PREFERRED_HOME;
        const first = MENU.find((row) => row.route && this.auth.hasPermission(row.permission));
        return first?.route ?? '/notfound';
    }
}
