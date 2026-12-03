import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { MessageService, PrimeTemplate } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ToastModule } from 'primeng/toast';
import { Subscription } from 'rxjs';
import { CheckNotice, CheckNotificationService, noticeKind, noticeText } from '../services/check-notifications.service';

const KEY = 'check-ready';

/** The pop-up when a check ends. Lives in the app layout, so it shows on any screen. */
@Component({
    selector: 'app-check-popups',
    standalone: true,
    imports: [ButtonModule, PrimeTemplate, ToastModule],
    providers: [MessageService],
    template: `
        <p-toast [key]="key" position="top-right">
            <ng-template let-message pTemplate="message">
                <div class="flex flex-col gap-2 flex-1 min-w-0">
                    <div class="flex items-start gap-2">
                        <i class="pi mt-1" [class]="message.severity === 'success' ? 'pi pi-check-circle' : 'pi pi-exclamation-triangle'"></i>
                        <div class="min-w-0">
                            <div class="font-semibold">{{ message.summary }}</div>
                            <div class="text-sm break-words">{{ message.detail }}</div>
                        </div>
                    </div>
                    <div class="flex justify-end">
                        <p-button label="View results" size="small" (onClick)="view(message.data)" />
                    </div>
                </div>
            </ng-template>
        </p-toast>
    `
})
export class CheckPopupsComponent implements OnInit, OnDestroy {
    private notices = inject(CheckNotificationService);
    private messages = inject(MessageService);
    private arrived?: Subscription;
    readonly key = KEY;

    ngOnInit(): void {
        this.arrived = this.notices.arrived.subscribe((n) =>
            this.messages.add({
                key: KEY,
                sticky: true,
                severity: n.status === 'completed' ? 'success' : n.status === 'failed' ? 'error' : 'warn',
                summary: `${noticeKind(n)}: ${noticeText(n).toLowerCase()}`,
                detail: n.title,
                data: n
            })
        );
        this.notices.start();
    }

    ngOnDestroy(): void {
        this.arrived?.unsubscribe();
        this.notices.stop();
    }

    view(n: CheckNotice): void {
        this.messages.clear(KEY);
        this.notices.open(n);
    }
}
