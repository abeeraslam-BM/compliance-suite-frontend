import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, Subscription, catchError, filter, of, switchMap, timer } from 'rxjs';
import { SUPPRESS_ERROR_TOAST } from '@/core/interceptors/globalinterceptor.interceptor';

export interface CheckNotice {
    check_id: string;
    kind: 'regulation' | 'policy';
    title: string;
    status: 'completed' | 'completed_with_errors' | 'failed';
    finished_at: string;
}

interface Activity {
    now: string;
    ended: CheckNotice[];
}

/** Kept per browser until the module has its own users. */
interface Saved {
    start: string | null;
    read: string[];
    shown: string[];
    muted: string[];
    viewed: string[]; // pages seen before the bell had their notice
}

const STORE = 'pc.check-notifications.v1';
const EVERY_MS = 15000;
const MOST_POPUPS = 3;
const MOST_MUTED = 200;

/** Watches for checks that ended: fills the bell and asks for a pop-up, on any screen. */
@Injectable({ providedIn: 'root' })
export class CheckNotificationService {
    private http = inject(HttpClient);
    private router = inject(Router);
    private poll?: Subscription;
    private saved = this.load();

    private all = signal<CheckNotice[]>([]);
    /** Only what hasn't been seen: opened, or viewed on its page, takes it off. */
    readonly items = computed(() => this.all().filter((n) => !this.isRead(n)));
    readonly unread = computed(() => this.items().length);
    readonly arrived = new Subject<CheckNotice>();

    start(): void {
        if (this.poll) return;
        this.poll = timer(0, EVERY_MS)
            .pipe(
                filter(() => !document.hidden),
                // a failed look must stay silent: it is tried again shortly
                switchMap(() => this.http.get<Activity>('/policyapi/check-activity', { context: new HttpContext().set(SUPPRESS_ERROR_TOAST, true) }).pipe(catchError(() => of(null))))
            )
            .subscribe((a) => a && this.apply(a));
    }

    stop(): void {
        this.poll?.unsubscribe();
        this.poll = undefined;
    }

    wanted(checkId: string): boolean {
        return !this.saved.muted.includes(checkId.toLowerCase());
    }

    setWanted(checkId: string, on: boolean): void {
        const id = checkId.toLowerCase();
        const others = this.saved.muted.filter((m) => m !== id);
        this.saved.muted = (on ? others : [...others, id]).slice(-MOST_MUTED);
        this.save();
    }

    isRead(n: CheckNotice): boolean {
        return this.saved.read.includes(this.key(n));
    }

    open(n: CheckNotice): void {
        this.markRead(n);
        this.router.navigate(['/policy', n.kind === 'policy' ? 'policy-checks' : 'regulation-checks', n.check_id]);
    }

    markAllRead(): void {
        this.saved.read = this.all().map((n) => this.key(n));
        this.refresh();
    }

    /** A finished check's page was opened: its notice is seen. */
    viewed(checkId: string): void {
        const id = checkId.toLowerCase();
        const keys = this.all()
            .filter((n) => n.check_id.toLowerCase() === id)
            .map((n) => this.key(n));
        if (keys.length) this.saved.read = [...new Set([...this.saved.read, ...keys])];
        else if (!this.saved.viewed.includes(id)) this.saved.viewed = [...this.saved.viewed, id].slice(-MOST_MUTED);
        this.refresh();
    }

    private markRead(n: CheckNotice): void {
        if (!this.isRead(n)) this.saved.read = [...this.saved.read, this.key(n)];
        this.refresh();
    }

    private apply(a: Activity): void {
        // first visit: only what ends from now on, not the past week
        this.saved.start ??= a.now;
        const start = Date.parse(this.saved.start);
        const items = a.ended.filter((n) => Date.parse(n.finished_at) >= start && this.wanted(n.check_id));
        const keys = new Set(items.map((n) => this.key(n)));
        const seen = items.filter((n) => this.saved.viewed.includes(n.check_id.toLowerCase())); // page opened before this look
        this.saved.viewed = [];
        const fresh = items.filter((n) => !this.saved.shown.includes(this.key(n)) && !seen.includes(n));
        this.saved.read = [...this.saved.read.filter((k) => keys.has(k)), ...seen.map((n) => this.key(n))];
        this.saved.shown = [...this.saved.shown.filter((k) => keys.has(k)), ...fresh.map((n) => this.key(n))];
        this.save();
        this.all.set(items);
        fresh.slice(0, MOST_POPUPS).forEach((n) => this.arrived.next(n));
    }

    /** A check that failed and was run again ends a second time: that is a new notice. */
    private key(n: CheckNotice): string {
        return `${n.check_id.toLowerCase()}|${n.finished_at}`;
    }

    private refresh(): void {
        this.save();
        this.all.update((list) => [...list]);
    }

    private load(): Saved {
        const empty: Saved = { start: null, read: [], shown: [], muted: [], viewed: [] };
        try {
            return { ...empty, ...JSON.parse(localStorage.getItem(STORE) ?? '{}') };
        } catch {
            return empty;
        }
    }

    private save(): void {
        try {
            localStorage.setItem(STORE, JSON.stringify(this.saved));
        } catch {
            // private window or full storage: notices still work until the page closes
        }
    }
}

export const noticeKind = (n: CheckNotice) => (n.kind === 'policy' ? 'Policy check' : 'Regulation check');

export const noticeText = (n: CheckNotice) => (n.status === 'completed' ? 'Results are ready' : n.status === 'failed' ? 'Could not finish' : 'Finished with some errors');
