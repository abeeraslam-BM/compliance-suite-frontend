import { Component, inject } from '@angular/core';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { IdleService } from '@/core/services/idle.service';

// Inactivity warning shown ~60s before auto-logout. "Stay signed in" resets the idle timer.
@Component({
    selector: 'app-idle-warning',
    standalone: true,
    imports: [DialogModule, ButtonModule],
    template: `
        <p-dialog [visible]="idle.warningVisible()" [modal]="true" [closable]="false" [draggable]="false" [resizable]="false" header="Session about to expire" [style]="{ width: '26rem' }">
            <p style="margin:0">
                You've been inactive. For your security you'll be signed out in
                <strong>{{ idle.countdown() }}</strong> second(s).
            </p>
            <ng-template pTemplate="footer">
                <button pButton type="button" label="Stay signed in" (click)="idle.stayActive()"></button>
            </ng-template>
        </p-dialog>
    `
})
export class IdleWarningComponent {
    idle = inject(IdleService);
}
