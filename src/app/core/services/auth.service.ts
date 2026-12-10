import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, firstValueFrom, map, of, shareReplay, switchMap, tap } from 'rxjs';
import { UserSession } from '@/core/models/app-user.model';

/** Outcome of a sign-in attempt. */
export type LoginResult = 'ok' | 'failed' | 'tooMany' | 'unavailable';

/**
 * Sign-in against the suite's identity service (`/auth/...`, reached through the proxy and later
 * the gateway).
 *
 * The proof of sign-in is two HttpOnly cookies the identity service sets; the app never sees or
 * stores a token. What the app keeps is the profile (`GET /auth/me/profile`) in memory: on every
 * page load `restore()` fetches it again, and a `401` means "not signed in". The guards, the menu
 * and the topbar read the profile through this service and nothing else.
 *
 * The first navigation runs alongside the app initialisers, not after them, so a guard can run
 * before the profile has arrived. Every guard therefore waits on `whenRestored()` first; without
 * that, a page refresh sometimes bounced a signed-in user to the login page.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
    private http = inject(HttpClient);

    private readonly _session = signal<UserSession | null>(null);
    readonly session = this._session.asReadonly();
    readonly isAuthenticated = computed(() => this._session() !== null);
    readonly permissions = computed<readonly string[]>(() => this._session()?.permissions ?? []);

    private refresh$?: Observable<boolean>;
    private restored?: Promise<boolean>;

    /**
     * `POST /auth/login`, then the profile. The identity service answers every failure (wrong
     * password, locked, disabled, unknown user) with the same `401`, so the app shows one message.
     */
    login(userId: string, password: string): Observable<LoginResult> {
        return this.http.post<{ userId: string; name: string }>('/auth/login', { userId: userId.trim(), password }).pipe(
            switchMap(() => this.loadProfile()),
            map((): LoginResult => 'ok'),
            catchError((err: unknown): Observable<LoginResult> => {
                if (err instanceof HttpErrorResponse && err.status === 401) return of('failed');
                if (err instanceof HttpErrorResponse && err.status === 429) return of('tooMany');
                console.error('Sign-in is unavailable:', err);
                return of('unavailable');
            })
        );
    }

    /** On app start: is there a live sign-in? Never fails; the app boots either way. Asks once. */
    restore(): Promise<boolean> {
        this.restored ??= firstValueFrom(
            this.loadProfile().pipe(
                map(() => true),
                catchError(() => {
                    this._session.set(null);
                    return of(false);
                })
            )
        );
        return this.restored;
    }

    /** Settles once `restore()` has its answer; the guards wait on this before reading the profile. */
    whenRestored(): Promise<void> {
        return (this.restored ?? Promise.resolve(false)).then(() => undefined);
    }

    /**
     * `POST /auth/refresh`, shared: when several calls get a `401` together they all wait on this
     * one request. A refresh token works exactly once, and two parallel refreshes look like a
     * stolen token to the identity service and sign the user out everywhere.
     */
    refresh(): Observable<boolean> {
        if (!this.refresh$) {
            this.refresh$ = this.http.post<void>('/auth/refresh', null).pipe(
                map(() => true),
                catchError(() => of(false)),
                finalize(() => (this.refresh$ = undefined)),
                shareReplay(1)
            );
        }
        return this.refresh$;
    }

    /** Fetch the profile again, for example after an unexpected `403` (access changed mid-session). */
    reloadProfile(): void {
        this.loadProfile().subscribe({ error: () => undefined });
    }

    /** `POST /auth/logout` (always `204`), then forget the profile. The caller navigates. */
    logout(): Observable<void> {
        return this.http.post<void>('/auth/logout', null).pipe(
            catchError(() => of(undefined)),
            map(() => undefined),
            finalize(() => this._session.set(null))
        );
    }

    /** Forget the profile without calling the service (the sign-in has already ended). */
    endSession(): void {
        this._session.set(null);
    }

    /** A route or menu entry without a code is open to every signed-in user. */
    hasPermission(code: string | undefined): boolean {
        if (!code) return true;
        return this.permissions().includes(code);
    }

    private loadProfile(): Observable<UserSession> {
        return this.http.get<UserSession>('/auth/me/profile').pipe(tap((profile) => this._session.set(profile)));
    }
}
