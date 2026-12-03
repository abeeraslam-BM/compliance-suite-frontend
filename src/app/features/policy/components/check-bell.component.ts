import { CommonModule } from '@angular/common';
import { Component, inject, viewChild } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { Popover, PopoverModule } from 'primeng/popover';
import { CheckNotice, CheckNotificationService, noticeKind, noticeText } from '../services/check-notifications.service';

/** The header bell: checks that ended, newest first. */
@Component({
    selector: 'app-check-bell',
    standalone: true,
    imports: [CommonModule, ButtonModule, PopoverModule],
    template: `
        <span class="relative inline-flex">
            <button pButton type="button" icon="pi pi-bell" class="text-surface-500 dark:text-surface-400 flex-shrink-0" severity="secondary" text rounded aria-label="Notifications" (click)="panel.toggle($event)"></button>
            @if (notices.unread()) {
                <span class="absolute top-0 right-0 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-xs leading-4 text-center font-semibold pointer-events-none">{{ notices.unread() }}</span>
            }
        </span>
        <p-popover #panel>
            <div class="w-80 max-w-full">
                <div class="flex items-center justify-between mb-2">
                    <span class="font-semibold">Notifications</span>
                    @if (notices.unread()) {
                        <a class="text-xs text-primary cursor-pointer" (click)="notices.markAllRead()">Clear all</a>
                    }
                </div>
                <div class="max-h-96 overflow-y-auto">
                    @for (n of notices.items(); track n.check_id + n.finished_at) {
                        <a class="flex items-start gap-2 p-2 rounded cursor-pointer hover:bg-surface-100 dark:hover:bg-surface-800" (click)="open(n)">
                            <i class="mt-1" [ngClass]="n.status === 'completed' ? 'pi pi-check-circle text-green-600' : 'pi pi-exclamation-triangle text-orange-500'"></i>
                            <span class="flex-1 min-w-0">
                                <span class="block text-sm font-semibold break-words">{{ n.title }}</span>
                                <span class="block text-xs text-surface-500">{{ kind(n) }} · {{ text(n) }} · {{ n.finished_at | date: 'd MMM, HH:mm' }}</span>
                            </span>
                        </a>
                    } @empty {
                        <div class="text-sm text-surface-500 py-4 text-center">Nothing new.</div>
                    }
                </div>
            </div>
        </p-popover>
    `
})
export class CheckBellComponent {
    readonly notices = inject(CheckNotificationService);
    readonly kind = noticeKind;
    readonly text = noticeText;
    private panel = viewChild.required<Popover>('panel');

    open(n: CheckNotice): void {
        this.panel().hide();
        this.notices.open(n);
    }
}
