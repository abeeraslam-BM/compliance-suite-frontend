import { Component, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { AuthService } from '@/core/services/auth.service';

/** "Analyse" on a library record: opens New Analysis with the regulation chosen. Hidden without UC15.ANALYSIS:ADD. */
@Component({
    selector: 'app-analyse-button',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule],
    template: `<a *ngIf="canAdd" [routerLink]="['/analysis/new']" [queryParams]="{ regulation: regulationId() }"><p-button label="Analyse" icon="pi pi-sparkles" size="small" /></a>`
})
export class AnalyseButtonComponent {
    readonly regulationId = input.required<number>();
    readonly canAdd = inject(AuthService).hasPermission(PERMISSIONS.uc15AnalysisAdd);
}
