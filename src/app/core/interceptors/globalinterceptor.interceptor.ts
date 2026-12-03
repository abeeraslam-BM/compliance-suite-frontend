import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { ErrorHandlerService } from '@/core/services/errorhandler.service';

/** Set on a request's HttpContext to keep a failure out of the error toast (polling calls, for instance). */
export const SUPPRESS_ERROR_TOAST = new HttpContextToken<boolean>(() => false);

/**
 * One error toast for every failed call, except where another part of the app already answers:
 * sign-in calls (`/auth/...`, handled by AuthService and the login page), `401` / `403`
 * (handled by the session interceptor) and requests that carry SUPPRESS_ERROR_TOAST.
 */
export const globalinterceptorInterceptor: HttpInterceptorFn = (req, next) => {
    const errorHandlerService = inject(ErrorHandlerService);
    return next(req).pipe(
        catchError((err: unknown) => {
            if (err instanceof HttpErrorResponse) {
                const quiet = req.url.startsWith('/auth/') || err.status === 401 || err.status === 403 || req.context.get(SUPPRESS_ERROR_TOAST);
                if (!quiet) errorHandlerService.handleError(err);
            } else {
                console.error('An error occurred:', err);
            }
            return throwError(() => err);
        })
    );
};
