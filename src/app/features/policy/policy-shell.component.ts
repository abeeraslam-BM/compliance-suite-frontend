import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CheckBellComponent } from './components/check-bell.component';
import { CheckPopupsComponent } from './components/check-popups.component';

/**
 * Frame around the ported UC-108 screens. In the UC-108 front end the check bell sat in the
 * top bar and the check pop-ups in the layout; this shell's layout folder is not edited, so both
 * live here instead and are active while a Policy and Procedure screen is open.
 */
@Component({
    selector: 'app-policy-shell',
    standalone: true,
    imports: [RouterOutlet, CheckBellComponent, CheckPopupsComponent],
    template: `
        <app-check-popups />
        <div class="flex justify-end -mb-2">
            <app-check-bell />
        </div>
        <router-outlet />
    `
})
export class PolicyShellComponent {}
