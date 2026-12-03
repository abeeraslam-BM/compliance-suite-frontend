import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, finalize, switchMap } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TooltipModule } from 'primeng/tooltip';
import { ClauseAction } from '../../components/clause-node.component';
import { ClauseViewerComponent } from '../../components/clause-viewer.component';
import { CheckNowComponent } from '../../components/check-now.component';
import { StageBarComponent } from '../../components/stage-bar.component';
import { ComplianceApiService, flatten } from '../../services/compliance-api.service';
import { DetectedField, DetectedKey, DocDetail, DocDetails, LibraryDoc, PublishResult, Visibility } from '../../models/library.model';
import { BASE, toDate, toIso, visibilityLabel } from '../../utils/display';

type FieldKey = Exclude<keyof DocDetails, 'visibility'>;

interface Field {
    key: FieldKey;
    label: string;
    kind: 'text' | 'choice' | 'date';
    detected: DetectedKey;
    required?: boolean;
    placeholder?: string;
}

const FIELDS: Field[] = [
    { key: 'code', label: 'Document code', kind: 'text', detected: 'code', required: true, placeholder: 'e.g. POL-ISP-004' },
    { key: 'title', label: 'Title', kind: 'text', detected: 'title', required: true },
    { key: 'doc_type', label: 'Type', kind: 'choice', detected: 'type' },
    { key: 'department', label: 'Department', kind: 'choice', detected: 'department' },
    { key: 'owner', label: 'Owner', kind: 'text', detected: 'owner' },
    { key: 'version', label: 'Version', kind: 'text', detected: 'version', required: true, placeholder: 'e.g. 1.0' },
    { key: 'approved_by', label: 'Approved by', kind: 'text', detected: 'approved_by', placeholder: 'e.g. Board Risk Committee' },
    { key: 'approval_date', label: 'Approval date', kind: 'date', detected: 'approval_date' },
    { key: 'effective_date', label: 'Effective date', kind: 'date', detected: 'effective' },
    { key: 'review_date', label: 'Next review date', kind: 'date', detected: 'review' },
    { key: 'doc_status', label: 'Status in the document', kind: 'text', detected: 'status', placeholder: 'e.g. Final' }
];

/** Filled in when the upload was opened from a finding's "Upload manual" (a document a policy refers to). */
interface Prefill {
    title: string;
    type: string;
    by: string | null; // the policy that refers to it
    back: string | null; // the page to return to
}

/** Upload: choose a file, confirm its details, review the clauses beside the original, publish. A draft is saved from upload on. */
@Component({
    selector: 'app-pc-upload',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, DatePickerModule, InputTextModule, MessageModule, SelectModule, TooltipModule, ClauseViewerComponent, CheckNowComponent, StageBarComponent],
    templateUrl: './upload.component.html'
})
export class UploadComponent implements OnInit {
    private api = inject(ComplianceApiService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private messages = inject(MessageService);
    private destroyRef = inject(DestroyRef);

    readonly steps = ['Choose file', 'Confirm details', 'Review clauses', 'Publish'];
    readonly fields = FIELDS;
    readonly visibilityOptions = (['all', 'dept', 'restricted'] as Visibility[]).map((value) => ({ value, label: visibilityLabel(value) }));

    step: 1 | 2 | 3 | 4 = 1;

    file: File | null = null;
    uploading = false;
    dragOver = false;
    alreadyStored: DocDetail | null = null;
    processError: string | null = null;

    detail: DocDetail | null = null;
    details: DocDetails | null = null;
    dates: Record<string, Date | null> = {};
    savingDetails = false;
    private library: LibraryDoc[] = [];

    editingId: number | null = null;
    busyId: number | null = null;
    acceptingAll = false;
    publishing = false;

    result: PublishResult | null = null;

    docTypes: string[] = []; // Configuration › Document types; the only types a document can have
    prefill: Prefill | null = null;

    private uploadSub?: Subscription;

    ngOnInit(): void {
        this.api
            .list()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((docs) => (this.library = docs));
        this.api
            .documentTypes()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((t) => (this.docTypes = t.types));
        const q = this.route.snapshot.queryParamMap;
        if (q.get('title')) {
            this.prefill = { title: q.get('title')!, type: q.get('type') ?? '', by: q.get('by'), back: q.get('back') };
        }
        const resume = Number(this.route.snapshot.queryParamMap.get('document'));
        if (!resume) return;
        this.api.get(resume).subscribe((detail) => {
            if (detail.document.status === 'draft') this.openDetails(detail);
            else this.router.navigate([BASE, 'library', resume]);
        });
    }

    onFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        input.value = ''; // the same file can be chosen again after Cancel
        if (file) this.start(file);
    }

    onDrop(event: DragEvent): void {
        event.preventDefault();
        this.dragOver = false;
        const file = event.dataTransfer?.files?.[0];
        if (file) this.start(file);
    }

    onDragOver(event: DragEvent, over: boolean): void {
        event.preventDefault();
        this.dragOver = over;
    }

    private start(file: File, reprocess = false): void {
        if (!/\.(docx|doc|pdf)$/i.test(file.name)) {
            this.messages.add({ severity: 'warn', summary: 'Unsupported file', detail: 'Choose a Word (.docx, .doc) or PDF file.' });
            return;
        }
        this.file = file;
        const stored = this.alreadyStored;
        this.alreadyStored = null;
        this.processError = null;
        this.uploading = true;
        this.uploadSub = this.api
            .upload(file, reprocess)
            .pipe(
                finalize(() => (this.uploading = false)),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe({
                next: (detail) => {
                    // only a file read just now comes back with the structure check
                    if (detail.check) this.openDetails(detail);
                    else this.alreadyStored = detail;
                },
                error: (e) => {
                    this.alreadyStored = stored; // refused: stay on the choice, with the reason
                    if (stored) this.processError = e?.error?.detail ?? 'The file could not be processed again.';
                }
            });
    }

    continueStored(): void {
        if (!this.alreadyStored) return;
        this.openDetails(this.alreadyStored);
        this.alreadyStored = null;
    }

    reprocess(): void {
        if (this.file) this.start(this.file, true);
    }

    get fileSize(): string {
        return this.file ? `${Math.max(1, Math.round(this.file.size / 1024))} KB` : '';
    }

    private openDetails(detail: DocDetail): void {
        this.detail = detail;
        const d = detail.document;
        this.details = {
            title: d.title,
            code: d.code,
            doc_type: d.doc_type,
            version: d.version,
            owner: d.owner,
            department: d.department,
            approved_by: d.approved_by,
            approval_date: d.approval_date,
            effective_date: d.effective_date,
            review_date: d.review_date,
            doc_status: d.doc_status,
            visibility: d.visibility ?? 'all'
        };
        this.dates = Object.fromEntries(FIELDS.filter((f) => f.kind === 'date').map((f) => [f.key, toDate(d[f.key])]));
        if (this.prefill) {
            if (this.prefill.type) this.details.doc_type = this.prefill.type;
            if (!this.details.title?.trim()) this.details.title = this.prefill.title;
        }
        this.step = 2;
    }

    /** Why the type needs a look: read from the file but matched to nothing, or not on the list any more. */
    get typeHint(): string | null {
        const type = this.details?.doc_type;
        if (!type) return 'Choose the type.';
        if (this.docTypes.length && !this.docTypes.includes(type)) return `“${type}” isn't one of your document types any more. Choose one from the list.`;
        const read = this.detail?.document.detected?.type;
        if (read?.confirm && type === read.value && !this.prefill?.type) {
            return read.detected_as ? `The file says “${read.detected_as}”, which matches none of your types. Please confirm.` : 'The type could not be read from the file. Please confirm.';
        }
        return null;
    }

    set(key: FieldKey, value: string | null): void {
        if (this.details) this.details[key] = value;
    }

    choices(key: FieldKey): string[] {
        if (key === 'doc_type') return this.docTypes;
        const shown = new Map<string, string>(); // one entry whatever its capitals or spaces
        this.library
            .map((d) => d.department)
            .filter((v): v is string => !!v)
            .forEach((v) => {
                const k = v.trim().replace(/\s+/g, ' ').toLowerCase();
                if (!shown.has(k)) shown.set(k, v.trim().replace(/\s+/g, ' '));
            });
        return [...shown.values()].sort();
    }

    private found(field: Field): DetectedField | null {
        const hit = this.detail?.document.detected?.[field.detected];
        return hit?.value ? hit : null;
    }

    isDetected(field: Field): boolean {
        return !!this.found(field);
    }

    detectedTip(field: Field): string {
        const d = this.found(field);
        if (!d) return '';
        if (d.source?.startsWith('generated')) return 'Not stated in the document: made from the type and title. Change it if you use your own codes.';
        if (d.source?.startsWith('earlier version')) return 'Same title as a stored document: its code is reused, so this upload becomes a new version of it.';
        return `Read from the document (${d.source}): “${d.raw}”`;
    }

    /** Published document with the code typed here: publishing replaces it. */
    get existingVersion(): LibraryDoc | undefined {
        const code = this.details?.code?.trim().toLowerCase();
        if (!code || !this.detail) return undefined;
        return this.library.find((d) => d.status === 'published' && d.code?.trim().toLowerCase() === code && d.document_id !== this.detail!.document.document_id);
    }

    get detailsValid(): boolean {
        const d = this.details;
        return !!d && !!d.title?.trim() && !!d.code?.trim() && !!d.version?.trim();
    }

    saveDetails(): void {
        if (!this.detail || !this.details || !this.detailsValid) return;
        const id = this.detail.document.document_id;
        const body: DocDetails = { ...this.details, title: this.details.title?.trim() || null, code: this.details.code?.trim() || null };
        FIELDS.filter((f) => f.kind === 'date').forEach((f) => (body[f.key] = toIso(this.dates[f.key])));
        this.savingDetails = true;
        this.api
            .updateDetails(id, body)
            .pipe(
                switchMap(() => this.api.get(id)),
                finalize(() => (this.savingDetails = false))
            )
            .subscribe((detail) => {
                this.detail = detail;
                this.step = 3;
            });
    }

    get counts() {
        const all = flatten(this.detail?.clauses ?? []);
        const count = (status: string) => all.filter((c) => c.review_status === status).length;
        return {
            total: all.length,
            pending: count('pending'),
            accepted: count('accepted'),
            dropped: count('dropped'),
            new: all.filter((c) => c.change === 'new' && c.review_status !== 'dropped').length
        };
    }

    onClauseAction(event: ClauseAction): void {
        const doc = this.detail?.document.document_id;
        if (!doc) return;
        const id = event.clause.clause_id;
        const status = (review_status: 'accepted' | 'pending' | 'dropped') => this.run(id, this.api.updateClause(doc, id, { review_status }));
        switch (event.kind) {
            case 'edit':
                this.editingId = id;
                return;
            case 'cancel':
                this.editingId = null;
                return;
            case 'accept':
                return status('accepted');
            case 'unaccept':
            case 'restore':
                return status('pending');
            case 'drop':
                return status('dropped');
            case 'split':
                return this.run(id, this.api.splitClause(doc, id));
            case 'unsplit':
                return this.run(id, this.api.unsplitClause(doc, id));
            case 'save':
                if (!event.change?.heading && !event.change?.paragraphs) {
                    this.editingId = null; // nothing changed
                    return;
                }
                return this.run(id, this.api.updateClause(doc, id, event.change), () => (this.editingId = null));
        }
    }

    /** One review request at a time; each returns the whole document. */
    private run(clauseId: number, request: Observable<DocDetail>, done?: () => void): void {
        if (this.busyId !== null) return;
        this.busyId = clauseId;
        request.pipe(finalize(() => (this.busyId = null))).subscribe((detail) => {
            this.detail = detail;
            done?.();
        });
    }

    acceptAll(): void {
        if (!this.detail) return;
        this.acceptingAll = true;
        this.api
            .acceptAll(this.detail.document.document_id)
            .pipe(finalize(() => (this.acceptingAll = false)))
            .subscribe((detail) => (this.detail = detail));
    }

    publish(): void {
        if (!this.detail || this.publishing) return;
        this.publishing = true;
        this.api
            .publish(this.detail.document.document_id)
            .pipe(finalize(() => (this.publishing = false)))
            .subscribe((result) => {
                this.result = result;
                this.step = 4;
                this.messages.add({ severity: 'success', summary: 'Published', detail: `${result.document.title} v${result.document.version}` });
            });
    }

    back(): void {
        if (this.step === 3) this.step = 2;
        else if (this.step === 2) this.reset();
    }

    reset(): void {
        this.uploadSub?.unsubscribe();
        this.step = 1;
        this.file = null;
        this.uploading = false;
        this.alreadyStored = null;
        this.detail = null;
        this.details = null;
        this.editingId = null;
        this.result = null;
        if (this.route.snapshot.queryParamMap.has('document')) this.router.navigate([], { queryParams: {} });
    }

    runCheck(id: number): void {
        this.router.navigate([BASE, 'policy-checks', 'new'], { queryParams: { document: id } });
    }

    openDocument(id: number): void {
        this.router.navigate([BASE, 'library', id]);
    }

    goBack(): void {
        if (this.prefill?.back) this.router.navigateByUrl(this.prefill.back);
    }
}
