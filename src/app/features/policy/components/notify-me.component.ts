import { Component, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { CheckNotificationService } from '../services/check-notifications.service';

/** On a running check: turn off the notice for this one check. */
@Component({
    selector: 'app-notify-me',
    standalone: true,
    imports: [FormsModule, ToggleSwitchModule],
    template: `
        <span class="inline-flex items-center gap-2 text-sm">
            <p-toggleswitch inputId="notify-me" [ngModel]="notices.wanted(checkId())" (ngModelChange)="notices.setWanted(checkId(), $event)" />
            <label for="notify-me" class="cursor-pointer">Notify me when ready</label>
        </span>
    `
})
export class NotifyMeComponent {
    readonly notices = inject(CheckNotificationService);
    readonly checkId = input.required<string>();
}
