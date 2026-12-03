import { Component, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ComplianceApiService } from '../services/compliance-api.service';
import { MissingDocument } from '../models/library.model';

/** D106: documents the checked policies send readers to that aren't uploaded, with an Upload button each.
 *  Shows nothing while document types are off or nothing is missing. */
@Component({
    selector: 'app-pc-missing-documents',
    standalone: true,
    imports: [CommonModule, ButtonModule],
    template: `
        @if (documents.length) {
            <div class="mt-4 p-4 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20">
                <div class="flex items-center gap-2 mb-1">
                    <i class="pi pi-file text-blue-600"></i>
                    <span class="font-semibold text-surface-900 dark:text-surface-0">Mentioned but not uploaded</span>
                </div>
                <div class="text-sm text-surface-600 dark:text-surface-300 mb-3">Your policies send readers to these documents for details. The gaps below stay gaps until they're uploaded; then only those gaps are checked again.</div>
                <div class="flex flex-col divide-y divide-blue-100 dark:divide-blue-900">
                    @for (d of documents; track d.title) {
                        <div class="flex flex-wrap items-center justify-between gap-3 py-2">
                            <div class="min-w-0">
                                <div class="font-medium text-surface-900 dark:text-surface-0">{{ d.title }}</div>
                                <div class="text-xs text-surface-500">{{ d.duties }} gap{{ d.duties === 1 ? '' : 's' }} point to it · referred to by {{ d.referred_by.join(', ') }}</div>
                            </div>
                            <p-button label="Upload" icon="pi pi-upload" size="small" [outlined]="true" (onClick)="upload(d)" />
                        </div>
                    }
                </div>
            </div>
        }
    `
})
export class MissingDocumentsComponent implements OnChanges {
    @Input({ required: true }) checkId!: string;

    private api = inject(ComplianceApiService);
    private router = inject(Router);
    documents: MissingDocument[] = [];

    ngOnChanges(): void {
        this.documents = [];
        if (!this.checkId) return;
        this.api.missingDocuments(this.checkId).subscribe({
            next: (r) => (this.documents = r.enabled ? r.documents : []),
            error: () => (this.documents = []) // an older server: nothing to show
        });
    }

    upload(d: MissingDocument): void {
        this.router.navigate(['/policy/upload'], {
            queryParams: { title: d.upload.title, type: d.upload.doc_type, by: d.referred_by[0] ?? null, back: this.router.url }
        });
    }
}
