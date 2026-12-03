import { Injectable, computed, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { AuthService } from './auth.service';

/** The shape the topbar shows: name, email, department and the roles as "profiles". */
export interface CurrentUserProfile {
    userId: string;
    name: string;
    email?: string | null;
    department?: string | null;
    designation?: string | null;
    profiles: string[];
}

/**
 * The signed-in user as the shell and the policy screens read it: a view over the profile
 * AuthService holds, with the role keys as `profiles`. No request of its own.
 */
@Injectable({ providedIn: 'root' })
export class CurrentUserService {
    private auth = inject(AuthService);

    readonly profile = computed<CurrentUserProfile | null>(() => {
        const s = this.auth.session();
        if (!s) return null;
        return { userId: s.userId, name: s.name, email: s.email, department: s.department, designation: s.designation, profiles: s.roles };
    });

    readonly initials = computed(() => {
        const name = this.profile()?.name?.trim();
        if (!name) return '';
        return name
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0].toUpperCase())
            .join('');
    });

    /** Kept for callers that subscribed to the platform version; the profile is already loaded. */
    load(): Observable<CurrentUserProfile | null> {
        return of(this.profile());
    }

    /** Nothing cached here; the profile is cleared by AuthService.logout(). */
    clear(): void {}
}
