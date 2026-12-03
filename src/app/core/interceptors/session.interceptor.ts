import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '@/core/services/auth.service';
import { LOGIN_URL } from '@/core/services/login.service';

/** The sign-in calls themselves: a 401 from these is an answer, not an expired session. */
const SIGN_IN_CALLS = ['/auth/login', '/auth/refresh', '/auth/logout'];

/**
 * Expired and forbidden calls, as the identity service expects the app to handle them:
 *  - `401`: one shared `POST /auth/refresh`, then the original call again, once. If the refresh
 *    itself fails the sign-in has ended: forget the profile and show the login page (with the
 *    current URL to return to) unless the app was only checking for a session at start-up.
 *  - `403`: signed in but without the permission. One message, no retry, and the profile is
 *    fetched again because access may have changed mid-session.
 */
export const sessionInterceptor: HttpInterceptorFn = (req, next) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const toast = inject(MessageService);

    if (SIGN_IN_CALLS.some((p) => req.url.startsWith(p))) {
        return next(req);
    }

    return next(req).pipe(
        catchError((err: unknown) => {
            if (!(err instanceof HttpErrorResponse)) return throwError(() => err);

            if (err.status === 401) {
                const hadSession = auth.isAuthenticated();
                return auth.refresh().pipe(
                    switchMap((refreshed) => {
                        if (refreshed) return next(req);
                        auth.endSession();
                        if (hadSession && !router.url.startsWith(LOGIN_URL)) {
                            router.navigate([LOGIN_URL], { queryParams: { returnUrl: router.url } });
                        }
                        return throwError(() => err);
                    })
                );
            }

            if (err.status === 403) {
                toast.add({ severity: 'warn', summary: 'No access', detail: 'You do not have access to this action.' });
                auth.reloadProfile();
            }
            return throwError(() => err);
        })
    );
};
