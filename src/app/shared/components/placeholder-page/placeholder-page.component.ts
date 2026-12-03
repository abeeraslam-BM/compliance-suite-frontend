import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

/**
 * Stand-in for a screen that is planned but not built. It shows the route's breadcrumb as the
 * title and the `data.placeholder` text as a note, so every menu entry opens a page from day one.
 * Replace the route's `loadComponent` with the real page and the placeholder disappears.
 */
@Component({
    selector: 'app-placeholder-page',
    standalone: true,
    template: `
        <div class="card">
            <h2 class="text-xl font-semibold mb-2">{{ title() }}</h2>
            <p class="text-surface-500 dark:text-surface-400 m-0">{{ note() }}</p>
        </div>
    `
})
export class PlaceholderPageComponent {
    private route = inject(ActivatedRoute);
    readonly title = toSignal(this.route.data.pipe(map((d) => (d['breadcrumb'] as string) ?? 'Coming soon')), { initialValue: '' });
    readonly note = toSignal(this.route.data.pipe(map((d) => (d['placeholder'] as string) ?? 'This screen is planned and not built yet.')), { initialValue: '' });
}
