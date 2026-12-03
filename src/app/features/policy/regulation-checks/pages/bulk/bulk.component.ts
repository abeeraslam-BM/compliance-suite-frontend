import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router, RouterModule } from '@angular/router';
import { finalize } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { CurrentUserService } from '@/core/services/current-user.service';
import { RegulationCheckApiService } from '../../services/regulation-check-api.service';
import { RegulationSummary, ScopeDocument } from '../../models/regulation-check.model';

interface BulkItem {
    key: number;
    file: string;
    title: string;
    country: string | null;
    regulator: string | null;
    regulator_folder: string | null;
    version_of: string | null;
    version_of_title: string | null;
    version_match: number | null;
    characters: number;
    pages: number | null;
    scanned: boolean;
    estimated_cost: number;
    problem: string | null;
    include: boolean;
}

interface BulkPreview {
    batch_id: string;
    items: BulkItem[];
    total_cost: number;
    regulators: { code: string; name: string; country: string | null }[];
}

interface Started {
    key: number;
    title: string;
    check_id?: string;
    error?: string;
}

/** 1.39: several regulations at once: files or a ZIP (Country/Regulator/file.pdf), a review table, then one check each
 *  (the worker runs them one after another). The cost shown is a rough guess from the size of each file. */
@Component({
    selector: 'app-pc-bulk-checks',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, CheckboxModule, InputTextModule, MessageModule, MultiSelectModule, SelectModule, TagModule],
    template: `
        <div class="card">
            <h1 class="text-2xl font-semibold mb-1">Check several regulations</h1>
            <p class="text-surface-500 m-0 mb-5 max-w-3xl">
                Add PDF or Word files, or a ZIP with folders <span class="font-mono text-sm">Country / Regulator / file.pdf</span>. Review the table, then start them all: they run one after another, each as its own check.
            </p>

            @if (!preview && !started) {
                <div class="border-2 border-dashed border-surface-300 dark:border-surface-600 rounded-lg p-8 text-center">
                    <input #picker type="file" multiple accept=".pdf,.docx,.zip" class="hidden" (change)="read(picker)" />
                    <i class="pi pi-upload text-3xl text-surface-400 mb-3"></i>
                    <div class="mb-3">Files are read here for a title and their size. Nothing is sent to a model until you start.</div>
                    <p-button label="Choose files or a ZIP" icon="pi pi-folder-open" [loading]="reading" (onClick)="picker.click()" />
                </div>
            }

            @if (error) {
                <p-message severity="error" [text]="error" styleClass="mt-4 w-full" />
            }

            @if (preview; as p) {
                <div class="overflow-x-auto">
                    <table class="w-full text-sm min-w-[64rem]">
                        <thead>
                            <tr class="text-left text-surface-500 border-b border-surface-200 dark:border-surface-700">
                                <th class="py-2 pr-2 w-10"></th>
                                <th class="py-2 pr-3 font-medium">File</th>
                                <th class="py-2 pr-3 font-medium">Title</th>
                                <th class="py-2 pr-3 font-medium">Regulator</th>
                                <th class="py-2 pr-3 font-medium">New version of</th>
                                <th class="py-2 pr-3 font-medium text-right">About</th>
                            </tr>
                        </thead>
                        <tbody>
                            @for (i of p.items; track i.key) {
                                <tr class="border-b border-surface-100 dark:border-surface-800 align-top" [class.opacity-50]="!i.include">
                                    <td class="py-2 pr-2"><p-checkbox [(ngModel)]="i.include" [binary]="true" [disabled]="!!i.problem" [ariaLabel]="'Include ' + i.file" /></td>
                                    <td class="py-2 pr-3 max-w-56">
                                        <div class="truncate" [title]="i.file">{{ i.file }}</div>
                                        <div class="text-xs text-surface-500">
                                            {{ i.pages ? i.pages + ' pages · ' : '' }}{{ i.characters | number }} characters
                                            @if (i.scanned) {
                                                · <span class="text-orange-600">scanned, read by OCR</span>
                                            }
                                        </div>
                                        @if (i.problem) {
                                            <div class="text-xs text-red-500">{{ i.problem }}</div>
                                        }
                                    </td>
                                    <td class="py-2 pr-3"><input pInputText [(ngModel)]="i.title" class="w-72" [attr.aria-label]="'Title of ' + i.file" /></td>
                                    <td class="py-2 pr-3">
                                        <p-select
                                            [options]="regulatorOptions"
                                            optionLabel="label"
                                            optionValue="value"
                                            [(ngModel)]="i.regulator"
                                            [filter]="true"
                                            placeholder="Choose"
                                            appendTo="body"
                                            styleClass="w-56"
                                            [ariaLabel]="'Regulator of ' + i.file"
                                        />
                                        @if (!i.regulator && i.regulator_folder) {
                                            <div class="text-xs text-surface-500 mt-1">Folder "{{ i.regulator_folder }}" matched no regulator</div>
                                        }
                                    </td>
                                    <td class="py-2 pr-3">
                                        <p-select [options]="versionOptions(i)" optionLabel="label" optionValue="value" [(ngModel)]="i.version_of" [filter]="true" appendTo="body" styleClass="w-64" [ariaLabel]="'Earlier version of ' + i.file" />
                                        @if (i.version_match) {
                                            <div class="text-xs text-surface-500 mt-1">Suggested: title {{ i.version_match * 100 | number: '1.0-0' }}% alike</div>
                                        }
                                    </td>
                                    <td class="py-2 pr-3 text-right whitespace-nowrap">\${{ i.estimated_cost | number: '1.2-2' }}</td>
                                </tr>
                            }
                        </tbody>
                    </table>
                </div>

                <div class="flex flex-wrap items-end gap-6 mt-5">
                    <div>
                        <label class="block text-sm font-medium mb-1" for="bulk-scope">Check against</label>
                        <p-multiselect
                            inputId="bulk-scope"
                            [options]="documents"
                            optionLabel="title"
                            optionValue="document_id"
                            [(ngModel)]="scope"
                            [filter]="true"
                            display="chip"
                            placeholder="All published policies and procedures"
                            appendTo="body"
                            styleClass="w-96"
                        />
                    </div>
                    <div class="flex-1"></div>
                    <div class="text-right">
                        <div class="text-sm text-surface-500">{{ chosen.length }} of {{ p.items.length }} regulations · about</div>
                        <div class="text-2xl font-semibold">\${{ total | number: '1.2-2' }}</div>
                        <div class="text-xs text-surface-500">Rough: from earlier checks, about $0.95 per 100,000 characters</div>
                    </div>
                </div>
                @if (missing) {
                    <p-message severity="warn" [text]="missing" styleClass="mt-3 w-full" />
                }
                <div class="flex justify-end gap-2 mt-4">
                    <p-button label="Start again" severity="secondary" [text]="true" (onClick)="reset()" />
                    <p-button [label]="'Start ' + chosen.length + ' check' + (chosen.length === 1 ? '' : 's')" icon="pi pi-play" [loading]="starting" [disabled]="!chosen.length || !!missing" (onClick)="start()" />
                </div>
            }

            @if (started) {
                <p-message severity="success" styleClass="w-full mb-3" [text]="okCount + ' check' + (okCount === 1 ? '' : 's') + ' queued. They run one after another; each appears in the list as it starts.'" />
                <ul class="text-sm">
                    @for (s of started; track s.key) {
                        <li class="py-1">
                            @if (s.check_id) {
                                <a [routerLink]="['/policy/regulation-checks', s.check_id]" class="text-primary">{{ s.title }}</a>
                            } @else {
                                {{ s.title }}: <span class="text-red-500">{{ s.error }}</span>
                            }
                        </li>
                    }
                </ul>
                <p-button label="Back to checks" icon="pi pi-arrow-left" [text]="true" (onClick)="back()" />
            }
        </div>
    `
})
export class BulkChecksComponent implements OnInit {
    private http = inject(HttpClient);
    private api = inject(RegulationCheckApiService);
    private router = inject(Router);
    private user = inject(CurrentUserService);

    preview: BulkPreview | null = null;
    started: Started[] | null = null;
    documents: ScopeDocument[] = [];
    regulations: RegulationSummary[] = [];
    scope: number[] = [];
    reading = false;
    starting = false;
    error: string | null = null;

    ngOnInit(): void {
        this.user.load().subscribe();
        this.api.documents().subscribe((d) => (this.documents = d));
        this.api.regulations().subscribe((r) => (this.regulations = r));
    }

    get regulatorOptions(): { label: string; value: string }[] {
        return (this.preview?.regulators ?? []).map((r) => ({ label: `${r.name} (${r.code})`, value: r.code }));
    }

    versionOptions(i: BulkItem): { label: string; value: string | null }[] {
        const same = this.regulations.filter((r) => !i.regulator || r.regulator === i.regulator);
        return [{ label: 'New regulation', value: null as string | null }].concat(same.map((r) => ({ label: `${r.title} (v${r.version})`, value: r.check_id })));
    }

    get chosen(): BulkItem[] {
        return (this.preview?.items ?? []).filter((i) => i.include && !i.problem);
    }

    get total(): number {
        return this.chosen.reduce((s, i) => s + i.estimated_cost, 0);
    }

    get missing(): string | null {
        const bad = this.chosen.filter((i) => !i.title.trim() || !i.regulator);
        return bad.length ? `Give a title and a regulator for: ${bad.map((i) => i.file).join(', ')}` : null;
    }

    read(picker: HTMLInputElement): void {
        const files = Array.from(picker.files ?? []);
        picker.value = '';
        if (!files.length) return;
        const form = new FormData();
        files.forEach((f) => form.append('files', f, f.name));
        form.append('submitted_by', this.user.profile()?.name ?? '');
        this.reading = true;
        this.error = null;
        this.http
            .post<BulkPreview>('/policyapi/checks/bulk/preview', form)
            .pipe(finalize(() => (this.reading = false)))
            .subscribe({
                next: (p) => (this.preview = { ...p, items: p.items.map((i) => ({ ...i, include: !i.problem })) }),
                error: (e) => (this.error = e?.error?.detail ?? 'The files could not be read.')
            });
    }

    start(): void {
        if (!this.preview || !this.chosen.length || this.missing) return;
        this.starting = true;
        this.error = null;
        this.http
            .post<{ started: Started[] }>('/policyapi/checks/bulk/start', {
                batch_id: this.preview.batch_id,
                items: this.chosen.map((i) => ({ key: i.key, title: i.title.trim(), regulator: i.regulator, version_of: i.version_of })),
                documents: this.scope.length ? this.scope : null,
                submitted_by: this.user.profile()?.name ?? null
            })
            .pipe(finalize(() => (this.starting = false)))
            .subscribe({
                next: (r) => {
                    this.started = r.started;
                    this.preview = null;
                },
                error: (e) => (this.error = e?.error?.detail ?? 'The checks could not be started.')
            });
    }

    get okCount(): number {
        return (this.started ?? []).filter((s) => s.check_id).length;
    }

    reset(): void {
        this.preview = null;
        this.started = null;
        this.error = null;
    }

    back(): void {
        this.router.navigate(['/policy/checks']);
    }
}
