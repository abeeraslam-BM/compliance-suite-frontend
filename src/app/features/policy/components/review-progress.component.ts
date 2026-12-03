import { Component, OnChanges, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { ChipModule } from 'primeng/chip';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MenuModule } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { ProgressBarModule } from 'primeng/progressbar';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { TooltipModule } from 'primeng/tooltip';
import { CurrentUserService } from '@/core/services/current-user.service';
import { BASE } from '../utils/display';

interface AcceptedFix {
    finding_id: string;
    priority: string;
    type: string;
    document_id: number | null;
    document: string | null;
    version: string | null;
    text: string | null;
    reason: string;
    decision: 'accept' | 'edit';
}

interface ReviewProgress {
    total: number;
    decided: number;
    accepted: number;
    edited: number;
    overridden: number;
    open: number;
    open_p1: number;
    fixes: AcceptedFix[];
}

interface SendBox {
    recipients: string[];
    channel: 'smtp' | 'outbox';
    documents: { document_id: number; title: string; version: string; word: boolean }[];
    max_recipients: number;
}

interface SentRow {
    id: string;
    sent_at: string;
    recipients: string[];
    attachments: string[];
    channel: string;
    status: string;
    sent_by: string;
    document: string | null;
}

const ADDRESS = /^[^@\s<>(),;:"]+@[^@\s<>(),;:"]+\.[^@\s<>(),;:"]{2,}$/;

/** D108: on a finished check, how far the review is, and what to do with the accepted fixes (stage 5, Fix).
 *  1.42: the report (PDF / Word) to download or email to the policy owner. */
@Component({
    selector: 'app-review-progress',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, CheckboxModule, ChipModule, DialogModule, InputTextModule, MenuModule, ProgressBarModule, SelectModule, TextareaModule, TooltipModule],
    template: `
        @if (progress; as p) {
            @if (p.total) {
                <div class="p-4 rounded-lg border border-surface-200 dark:border-surface-700 flex flex-wrap items-center justify-between gap-4">
                    <div class="flex-1 min-w-64">
                        <div class="font-semibold mb-1">Your review: {{ p.decided }} of {{ p.total }} done</div>
                        <p-progressbar [value]="p.total ? (100 * p.decided) / p.total : 0" [showValue]="false" styleClass="h-2 mb-1 max-w-xl" />
                        <div class="text-xs text-surface-500">
                            @if (p.open_p1) {
                                Start with the {{ p.open_p1 }} open P1 item{{ p.open_p1 === 1 ? '' : 's' }}.
                            }
                            {{ p.accepted + p.edited }} accepted · {{ p.overridden }} disagreed · {{ p.open }} open
                        </div>
                        @if (downloadError) {
                            <div class="text-red-500 text-xs mt-1">{{ downloadError }}</div>
                        }
                        @if (sends.length) {
                            <div class="text-xs text-surface-500 mt-1">
                                Last sent {{ sends[0].sent_at | date: 'd MMM, HH:mm' }} to {{ sends[0].recipients.join(', ') }}
                                @if (sends[0].channel === 'outbox') {
                                    (saved to the outbox, no mail server set)
                                }
                            </div>
                        }
                    </div>
                    <div class="flex flex-wrap gap-2">
                        <p-menu #downloads [model]="downloadItems" [popup]="true" appendTo="body" />
                        <p-button label="Download report" icon="pi pi-download" severity="secondary" [outlined]="true" [loading]="downloading" (onClick)="downloads.toggle($event)" />
                        <p-button label="Send to policy owner" icon="pi pi-send" severity="secondary" [outlined]="true" (onClick)="openSend()" />
                        <span [pTooltip]="fixes ? 'Downloads the accepted fixes (what to add, where, why) and opens the upload for the new version' : 'Accept fixes first'" tooltipPosition="top">
                            <p-button [label]="'Start new version with ' + fixes + ' accepted fix' + (fixes === 1 ? '' : 'es')" icon="pi pi-arrow-right" iconPos="right" [disabled]="!fixes" (onClick)="startVersion(p)" />
                        </span>
                    </div>
                </div>
            }
        }

        <p-dialog header="Send to policy owner" [(visible)]="sending" [modal]="true" [style]="{ width: '36rem' }" appendTo="body">
            @if (box; as b) {
                <div class="flex flex-col gap-4">
                    <div>
                        <label class="block text-sm font-medium mb-1" for="send-to">To</label>
                        <div class="flex flex-wrap gap-2 mb-2">
                            @for (r of to; track r) {
                                <p-chip [label]="r" [removable]="true" (onRemove)="remove(r)" />
                            }
                        </div>
                        <input pInputText id="send-to" class="w-full" [(ngModel)]="typed" placeholder="name@bank.com, press Enter to add" (keydown)="onKey($event)" (blur)="add()" />
                        @if (addressError) {
                            <div class="text-red-500 text-xs mt-1">{{ addressError }}</div>
                        }
                    </div>
                    @if (b.documents.length > 1) {
                        <div>
                            <label class="block text-sm font-medium mb-1" for="send-doc">Report for</label>
                            <p-select inputId="send-doc" [options]="documentOptions" [(ngModel)]="documentId" optionLabel="label" optionValue="value" class="w-full" />
                        </div>
                    }
                    <div>
                        <label class="block text-sm font-medium mb-1" for="send-note">Message (optional)</label>
                        <textarea pTextarea id="send-note" [(ngModel)]="note" rows="3" class="w-full" maxlength="2000"></textarea>
                    </div>
                    <div class="flex gap-6">
                        <label class="flex items-center gap-2 cursor-pointer"><p-checkbox [(ngModel)]="attachPdf" [binary]="true" />PDF</label>
                        <label class="flex items-center gap-2 cursor-pointer"><p-checkbox [(ngModel)]="attachWord" [binary]="true" />Word</label>
                        @if (wordPolicies.length) {
                            <label class="flex items-center gap-2 cursor-pointer" pTooltip="The policy's own Word file with the accepted fixes as tracked changes, to accept or reject in Word (a PDF policy: a Word file made from its text)">
                                <p-checkbox [(ngModel)]="attachTracked" [binary]="true" />Policy with tracked changes
                            </label>
                        }
                    </div>
                    @if (b.channel === 'outbox') {
                        <div class="text-xs text-surface-500">No mail server is set, so the email is saved to the server's outbox folder instead of being sent.</div>
                    }
                    @if (sendError) {
                        <div class="text-red-500 text-sm">{{ sendError }}</div>
                    }
                </div>
            }
            <ng-template #footer>
                <p-button label="Cancel" severity="secondary" [text]="true" (onClick)="sending = false" />
                <p-button label="Send" icon="pi pi-send" [loading]="busy" [disabled]="!canSend" (onClick)="send()" />
            </ng-template>
        </p-dialog>
    `
})
export class ReviewProgressComponent implements OnChanges {
    private http = inject(HttpClient);
    private router = inject(Router);
    private currentUser = inject(CurrentUserService);

    readonly checkId = input.required<string>();

    progress: ReviewProgress | null = null;
    sends: SentRow[] = [];
    box: SendBox | null = null;
    sending = false;
    busy = false;
    downloading = false;
    to: string[] = [];
    typed = '';
    note = '';
    documentId: number | null = null;
    attachPdf = true;
    attachWord = true;
    attachTracked = false;
    addressError = '';
    downloadError = '';
    sendError = '';

    downloadItems: MenuItem[] = [];

    /** Policies of this check (each can get its accepted fixes as tracked changes; a PDF one in a Word file made from its text). */
    get wordPolicies(): { document_id: number; title: string }[] {
        const docs = this.box?.documents ?? [];
        return docs.filter((d) => this.documentId === null || d.document_id === this.documentId);
    }

    private menu(docs: SendBox['documents']): void {
        this.downloadItems = [
            { label: 'Report as PDF', icon: 'pi pi-file-pdf', command: () => this.download('pdf') },
            { label: 'Report as Word', icon: 'pi pi-file-word', command: () => this.download('docx') },
            ...docs.map((d) => ({
                label: `${d.title}: accepted fixes as tracked changes${d.word ? '' : ' (Word made from the PDF)'}`,
                icon: 'pi pi-pencil',
                command: () => this.downloadTracked(d.document_id),
                disabled: !this.fixes
            }))
        ];
    }

    ngOnChanges(): void {
        this.currentUser.load().subscribe();
        this.http.get<ReviewProgress>(`/policyapi/checks/${this.checkId()}/review`).subscribe({
            next: (p) => (this.progress = p),
            error: () => (this.progress = null)
        });
        this.loadSends();
        this.menu([]);
        this.http.get<SendBox>(`/policyapi/checks/${this.checkId()}/send`).subscribe({ next: (b) => this.menu(b.documents), error: () => {} });
    }

    get fixes(): number {
        return this.progress ? this.progress.accepted + this.progress.edited : 0;
    }

    get documentOptions(): { label: string; value: number | null }[] {
        const all: { label: string; value: number | null }[] = [{ label: 'All policies in this check', value: null }];
        return all.concat((this.box?.documents ?? []).map((d) => ({ label: d.title + (d.version ? `, version ${d.version}` : ''), value: d.document_id })));
    }

    get canSend(): boolean {
        return !!this.to.length && (this.attachPdf || this.attachWord || this.attachTracked) && !this.busy && !this.typed.trim();
    }

    private get by(): string {
        return this.currentUser.profile()?.name ?? 'Unknown user';
    }

    private loadSends(): void {
        this.http.get<SentRow[]>(`/policyapi/checks/${this.checkId()}/sends`).subscribe({
            next: (s) => (this.sends = s),
            error: () => (this.sends = [])
        });
    }

    openSend(): void {
        this.sendError = this.addressError = this.typed = this.note = '';
        this.http.get<SendBox>(`/policyapi/checks/${this.checkId()}/send`).subscribe({
            next: (b) => {
                this.box = b;
                this.to = [...b.recipients];
                this.documentId = b.documents.length === 1 ? b.documents[0].document_id : null;
                this.sending = true;
            },
            error: () => (this.sendError = 'Could not open the send box.')
        });
    }

    onKey(e: KeyboardEvent): void {
        if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
            e.preventDefault();
            this.add();
        }
    }

    /** The typed text as one or more addresses (comma, semicolon or space separated). */
    add(): void {
        const parts = this.typed
            .split(/[,;\s]+/)
            .map((s) => s.trim())
            .filter(Boolean);
        const bad = parts.filter((s) => !ADDRESS.test(s));
        for (const s of parts.filter((s) => ADDRESS.test(s))) {
            if (!this.to.some((t) => t.toLowerCase() === s.toLowerCase())) this.to.push(s);
        }
        const max = this.box?.max_recipients ?? 20;
        this.addressError = bad.length ? `Not an email address: ${bad.join(', ')}` : this.to.length > max ? `At most ${max} recipients` : '';
        this.typed = bad.join(' ');
    }

    remove(address: string): void {
        this.to = this.to.filter((t) => t !== address);
    }

    send(): void {
        this.busy = true;
        this.sendError = '';
        const attach = [this.attachPdf ? 'pdf' : null, this.attachWord ? 'docx' : null, this.attachTracked ? 'tracked' : null].filter(Boolean);
        this.http.post<SentRow>(`/policyapi/checks/${this.checkId()}/send`, { to: this.to, note: this.note || null, document_id: this.documentId, attach, by: this.by }).subscribe({
            next: () => {
                this.busy = false;
                this.sending = false;
                this.loadSends();
            },
            error: (e) => {
                this.busy = false;
                this.sendError = e?.error?.detail ?? 'Sending failed.';
            }
        });
    }

    download(format: 'pdf' | 'docx'): void {
        this.downloading = true;
        this.http.get(`/policyapi/checks/${this.checkId()}/report`, { params: { format, by: this.by }, observe: 'response', responseType: 'blob' }).subscribe({
            next: (r) => {
                this.downloading = false;
                const header = r.headers.get('Content-Disposition') ?? '';
                const name = decodeURIComponent(header.split("filename*=UTF-8''")[1] ?? `report.${format}`);
                this.save(r.body as Blob, name);
            },
            error: () => (this.downloading = false)
        });
    }

    downloadTracked(documentId: number): void {
        this.downloading = true;
        this.downloadError = '';
        this.http.get(`/policyapi/checks/${this.checkId()}/tracked`, { params: { document_id: documentId }, observe: 'response', responseType: 'blob' }).subscribe({
            next: (r) => {
                this.downloading = false;
                const header = r.headers.get('Content-Disposition') ?? '';
                this.save(r.body as Blob, decodeURIComponent(header.split("filename*=UTF-8''")[1] ?? 'policy - tracked changes.docx'));
            },
            error: async (e) => {
                this.downloading = false;
                const text = e?.error instanceof Blob ? await e.error.text() : '';
                try {
                    this.downloadError = JSON.parse(text).detail;
                } catch {
                    this.downloadError = 'Could not make the tracked-changes file.';
                }
            }
        });
    }

    private save(blob: Blob, name: string): void {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        URL.revokeObjectURL(url);
    }

    /** The fix list as CSV (one row per accepted fix, by document), then the upload for the new version. */
    startVersion(p: ReviewProgress): void {
        const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const rows = [['Document', 'Version', 'Priority', 'Change', 'Text to add or change', 'Why'].map(cell).join(',')].concat(
            [...p.fixes].sort((a, b) => (a.document ?? '').localeCompare(b.document ?? '') || a.priority.localeCompare(b.priority)).map((f) => [f.document ?? 'New document', f.version, f.priority, f.type, f.text, f.reason].map(cell).join(','))
        );
        this.save(new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `accepted-fixes-${this.checkId().slice(0, 8)}.csv`);
        this.router.navigate([BASE, 'upload']); // the edited policy, same code → saved as its next version
    }
}
