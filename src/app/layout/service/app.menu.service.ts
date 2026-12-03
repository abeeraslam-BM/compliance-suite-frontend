import { Injectable, inject } from '@angular/core';
import { Observable, map, of } from 'rxjs';
import { MenuRouteInfo } from '../models/MenuRouteInfo';
import { MENU } from '@/core/config/menu';
import { AuthService } from '@/core/services/auth.service';

/**
 * Serves the sidebar model to the menu components. The list lives in `core/config/menu.ts` and is
 * filtered by the signed-in user's permissions; a group with no visible child is dropped too.
 * The method names are the System X2 ones so `app.menu.ts` is unchanged.
 */
@Injectable({ providedIn: 'root' })
export class MenuService {
    private auth = inject(AuthService);

    getMenuRouteInfo(): Observable<MenuRouteInfo[]> {
        const allowed = MENU.filter((r) => this.auth.hasPermission(r.permission));
        const groups = allowed.filter((r) => r.parentId === null && allowed.some((c) => c.parentId === r.id));
        const children = allowed.filter((r) => r.parentId !== null);
        return of([...groups, ...children]);
    }

    getMenuTitle(key: string, fallback: string = key): Observable<string> {
        return this.getMenuRouteInfo().pipe(map((rows) => rows.find((r) => r.key === key)?.label || fallback));
    }

    /** Nothing is cached; kept because LoginService.logout() calls it. */
    clear(): void {}
}
