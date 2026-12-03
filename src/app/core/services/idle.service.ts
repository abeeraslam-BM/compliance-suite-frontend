import { Injectable, NgZone, inject, signal } from '@angular/core';
import { LoginService } from './login.service';

// Auto-logout after inactivity. 15 min idle; warn 60s before. Cross-tab synced via localStorage:
// all tabs share one idle clock (lastActivity) and one logout signal.
const IDLE_MS = 15 * 60 * 1000;
const WARN_MS = 60 * 1000;
const WRITE_THROTTLE_MS = 2000;
const ACTIVITY_KEY = 'x2_lastActivity';
const LOGOUT_KEY = 'x2_idleLogout';

@Injectable({ providedIn: 'root' })
export class IdleService {
    private zone = inject(NgZone);
    private loginService = inject(LoginService);

    readonly warningVisible = signal(false);
    readonly countdown = signal(0); // seconds until logout

    private running = false;
    private lastWrite = 0;
    private timer?: any;
    private readonly events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click', 'wheel'];
    private readonly onActivity = () => this.recordActivity();
    private readonly onStorage = (e: StorageEvent) => this.handleStorage(e);

    start(): void {
        if (this.running) return;
        this.running = true;
        this.writeActivity();
        // Listen outside Angular so mousemove doesn't trigger change detection constantly.
        this.zone.runOutsideAngular(() => {
            this.events.forEach((ev) => window.addEventListener(ev, this.onActivity, { passive: true }));
            this.timer = setInterval(() => this.check(), 1000);
        });
        window.addEventListener('storage', this.onStorage);
    }

    stop(): void {
        if (!this.running) return;
        this.running = false;
        this.events.forEach((ev) => window.removeEventListener(ev, this.onActivity));
        window.removeEventListener('storage', this.onStorage);
        if (this.timer) clearInterval(this.timer);
        this.warningVisible.set(false);
    }

    // "Stay signed in" button.
    stayActive(): void {
        this.writeActivity(true);
        this.zone.run(() => this.warningVisible.set(false));
    }

    private recordActivity(): void {
        const now = Date.now();
        if (now - this.lastWrite < WRITE_THROTTLE_MS) return; // throttle localStorage writes
        this.writeActivity();
        if (this.warningVisible()) this.zone.run(() => this.warningVisible.set(false));
    }

    private writeActivity(force = false): void {
        const now = Date.now();
        if (force || now - this.lastWrite >= WRITE_THROTTLE_MS) {
            this.lastWrite = now;
            localStorage.setItem(ACTIVITY_KEY, now.toString());
        }
    }

    private lastActivity(): number {
        return Number(localStorage.getItem(ACTIVITY_KEY)) || Date.now();
    }

    private check(): void {
        if (!this.running) return;
        const idleFor = Date.now() - this.lastActivity();
        if (idleFor >= IDLE_MS) {
            this.triggerLogout(true);
        } else if (idleFor >= IDLE_MS - WARN_MS) {
            const secs = Math.max(0, Math.ceil((IDLE_MS - idleFor) / 1000));
            this.zone.run(() => {
                this.countdown.set(secs);
                this.warningVisible.set(true);
            });
        }
    }

    private triggerLogout(broadcast: boolean): void {
        this.stop();
        if (broadcast) localStorage.setItem(LOGOUT_KEY, Date.now().toString()); // notify other tabs
        this.zone.run(() => this.loginService.logout());
    }

    private handleStorage(e: StorageEvent): void {
        if (e.key === LOGOUT_KEY) {
            this.triggerLogout(false); // another tab logged out
        } else if (e.key === ACTIVITY_KEY && this.warningVisible()) {
            this.zone.run(() => this.warningVisible.set(false)); // activity in another tab
        }
    }
}
