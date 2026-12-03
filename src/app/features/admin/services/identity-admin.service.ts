import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/** One account as the identity service lists it (`GET /auth/admin/users`). */
export interface AdminUser {
    userId: string;
    name: string;
    email: string | null;
    department: string | null;
    designation: string | null;
    /** Role keys (for example `admin`, `officer`); titles come from `AdminRole`. */
    roles: string[];
    active: boolean;
    /** True while a lock-out from failed sign-ins is still running. */
    locked: boolean;
}

/** One role bundle (`GET /auth/admin/roles`): read-only, seeded by the identity service. */
export interface AdminRole {
    key: string;
    title: string;
    description: string | null;
    /** Permission codes (`SCREEN:ACTION`), sorted by the service. */
    permissions: string[];
}

/** Body of `POST /auth/admin/users`. */
export interface NewUserBody {
    userId: string;
    name: string;
    email?: string;
    department?: string;
    designation?: string;
    password: string;
    roles: string[];
}

/**
 * Body of `PATCH /auth/admin/users/{userId}`: only the fields to change. The service refuses
 * unknown fields, and an empty string clears email, department or designation.
 */
export interface UserPatchBody {
    name?: string;
    email?: string;
    department?: string;
    designation?: string;
    active?: boolean;
    unlock?: boolean;
}

/**
 * The identity service's admin routes under `/auth/admin` (users and roles), one method per
 * route, over the normal HttpClient so the session and error interceptors apply; the session
 * cookies carry the sign-in, and a 4xx answers with `{ detail }` in plain words for the page to show.
 */
@Injectable({ providedIn: 'root' })
export class IdentityAdminService {
    private http = inject(HttpClient);
    private readonly base = '/auth/admin';

    /** GET /auth/admin/users */
    users(): Observable<AdminUser[]> {
        return this.http.get<AdminUser[]>(`${this.base}/users`);
    }

    /** POST /auth/admin/users -> 201 with the new account. */
    createUser(body: NewUserBody): Observable<AdminUser> {
        return this.http.post<AdminUser>(`${this.base}/users`, body);
    }

    /** PATCH /auth/admin/users/{userId} with the changed fields only. */
    patchUser(userId: string, body: UserPatchBody): Observable<AdminUser> {
        return this.http.patch<AdminUser>(`${this.base}/users/${encodeURIComponent(userId)}`, body);
    }

    /** PUT /auth/admin/users/{userId}/roles: replaces the whole role list. */
    setRoles(userId: string, roles: string[]): Observable<AdminUser> {
        return this.http.put<AdminUser>(`${this.base}/users/${encodeURIComponent(userId)}/roles`, { roles });
    }

    /** POST /auth/admin/users/{userId}/password -> 204. */
    setPassword(userId: string, password: string): Observable<void> {
        return this.http.post<void>(`${this.base}/users/${encodeURIComponent(userId)}/password`, { password });
    }

    /** GET /auth/admin/roles */
    roles(): Observable<AdminRole[]> {
        return this.http.get<AdminRole[]>(`${this.base}/roles`);
    }
}
