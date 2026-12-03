import { Component, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { STAGES, StageKey, stageIndex } from '../utils/stage';

/** D108: Add → Publish → Check → Review → Fix, with the current stage marked; the same bar on every flow page. */
@Component({
    selector: 'app-stage-bar',
    standalone: true,
    imports: [CommonModule],
    template: `
        <ol class="flex flex-wrap items-center gap-x-2 gap-y-3 m-0 p-0 list-none" aria-label="Stage">
            @for (s of stages; track s.key; let i = $index; let last = $last) {
                <li class="flex items-center gap-2 text-sm" [attr.aria-current]="i === at() ? 'step' : null" [title]="s.help">
                    <span
                        class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0"
                        [ngClass]="i < at() ? 'bg-primary text-primary-contrast' : i === at() ? 'border-2 border-primary text-primary' : 'border border-surface-300 dark:border-surface-600 text-surface-500'"
                    >
                        @if (i < at()) {
                            <i class="pi pi-check text-xs"></i>
                        } @else {
                            {{ i + 1 }}
                        }
                    </span>
                    <span [ngClass]="i === at() ? 'font-semibold text-surface-900 dark:text-surface-0' : i < at() ? 'text-primary font-medium' : 'text-surface-500'">{{ s.label }}</span>
                </li>
                @if (!last) {
                    <li aria-hidden="true" class="h-0.5 flex-1 min-w-6" [ngClass]="i < at() ? 'bg-primary' : 'bg-surface-200 dark:bg-surface-700'"></li>
                }
            }
        </ol>
    `
})
export class StageBarComponent {
    readonly stage = input.required<StageKey>();
    readonly stages = STAGES;
    readonly at = computed(() => stageIndex(this.stage()));
}
