import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { finalize } from 'rxjs';
import { TreeNode } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TagModule } from 'primeng/tag';
import { TreeModule } from 'primeng/tree';
import { CurrentUserService } from '@/core/services/current-user.service';
import { ComplianceApiService } from '../services/compliance-api.service';
import { Clause } from '../models/library.model';
import { RecheckResult, RegulationCheckApiService } from '../regulation-checks/services/regulation-check-api.service';

/** A23: "Check against other clauses". Tick whole policies, sections and / or single clauses (any mix, several
 *  policies); the agent judges the finding's obligations against them. Nothing changes by itself: when everything is
 *  now covered, the person can close the finding as covered (a decision naming the clauses). */
@Component({
    selector: 'app-pc-recheck-dialog',
    standalone: true,
    imports: [CommonModule, ButtonModule, DialogModule, TagModule, TreeModule],
    template: `
        <p-dialog header="Check against other clauses" [(visible)]="visible" (visibleChange)="visibleChange.emit($event)" [modal]="true" [style]="{ width: '46rem', maxWidth: '95vw' }" appendTo="body" (onShow)="open()">
            @if (!result) {
                <p class="text-sm text-surface-500 mt-0 mb-3">Tick whole policies, sections or single clauses, from one or several policies. A whole policy is searched for the clauses that best match; at most 30 clauses are read.</p>
                <p-tree
                    [value]="nodes"
                    selectionMode="checkbox"
                    [(selection)]="selected"
                    [filter]="true"
                    filterMode="lenient"
                    filterPlaceholder="Search policies, sections and clauses"
                    (onNodeExpand)="expand($event.node)"
                    [loading]="loadingDocs"
                    styleClass="w-full max-h-[26rem] overflow-auto"
                />
                @if (error) {
                    <div class="text-sm text-red-500 mt-2"><i class="pi pi-exclamation-circle mr-1"></i>{{ error }}</div>
                }
                <div class="flex justify-between items-center mt-4">
                    <span class="text-sm text-surface-500">{{ summary }}</span>
                    <p-button label="Check" icon="pi pi-search" [loading]="checking" [disabled]="!picks.any" (onClick)="check()" />
                </div>
            } @else {
                @for (r of result.requirements; track r.requirement_id) {
                    <div class="mb-4 pb-3 border-b border-surface-200 dark:border-surface-700">
                        <div class="text-sm text-surface-800 dark:text-surface-100 mb-2">{{ r.text }}</div>
                        <div class="flex items-center gap-2 text-sm mb-2">
                            <span class="text-surface-500">Before</span><p-tag [value]="r.before || '–'" severity="secondary" />
                            <i class="pi pi-arrow-right text-xs text-surface-400"></i>
                            <span class="text-surface-500">Now</span><p-tag [value]="r.verdict" [severity]="tone(r.verdict)" />
                            <span class="text-xs text-surface-400 ml-auto">read {{ r.read.clauses }} clause{{ r.read.clauses === 1 ? '' : 's' }}</span>
                        </div>
                        @for (q of r.quotes; track $index) {
                            <div class="pl-3 border-l-2 border-green-300 mb-2 text-sm">
                                <div class="text-xs text-surface-500">{{ q.document }} · {{ q.section }}</div>
                                <div class="italic">"{{ q.quote }}"</div>
                            </div>
                        }
                        @if (r.reasoning) {
                            <div class="text-xs text-surface-500">{{ r.reasoning }}</div>
                        }
                    </div>
                }
                @if (error) {
                    <div class="text-sm text-red-500 mb-2">{{ error }}</div>
                }
                <div class="flex justify-end gap-2">
                    <p-button label="Check other clauses" severity="secondary" [text]="true" (onClick)="result = null" />
                    @if (result.all_covered) {
                        <p-button label="Close as covered" icon="pi pi-check" [loading]="saving" (onClick)="closeCovered()" />
                    } @else {
                        <p-button label="Close" severity="secondary" (onClick)="visible = false; visibleChange.emit(false)" />
                    }
                </div>
            }
        </p-dialog>
    `
})
export class RecheckDialogComponent {
    @Input() findingId!: string;
    @Input() visible = false;
    @Output() visibleChange = new EventEmitter<boolean>();
    /** Emitted after the finding was closed as covered: the page reloads it. */
    @Output() decided = new EventEmitter<void>();

    private library = inject(ComplianceApiService);
    private api = inject(RegulationCheckApiService);
    private currentUser = inject(CurrentUserService);

    nodes: TreeNode[] = [];
    selected: TreeNode[] = [];
    loadingDocs = false;
    checking = false;
    saving = false;
    error: string | null = null;
    result: RecheckResult | null = null;

    open(): void {
        this.result = null;
        this.error = null;
        if (this.nodes.length) return;
        this.loadingDocs = true;
        this.library
            .list()
            .pipe(finalize(() => (this.loadingDocs = false)))
            .subscribe({
                next: (docs) =>
                    (this.nodes = docs
                        .filter((d) => d.status === 'published')
                        .map((d) => ({
                            key: `d${d.document_id}`,
                            label: d.title || d.file_name,
                            data: { type: 'doc', id: d.document_id },
                            leaf: false,
                            icon: 'pi pi-file'
                        }))),
                error: () => (this.error = 'The policies could not be loaded.')
            });
    }

    /** A policy's sections and clauses, loaded when it is opened. */
    expand(node: TreeNode): void {
        if (node.data?.type !== 'doc' || node.children?.length) return;
        node.loading = true;
        this.library
            .get(node.data.id)
            .pipe(finalize(() => (node.loading = false)))
            .subscribe((d) => {
                const build = (c: Clause): TreeNode => ({
                    key: `c${c.clause_id}`,
                    label: [c.number, c.heading].filter(Boolean).join(' ') || (c.plain_text || '').slice(0, 90),
                    data: { type: 'clause', id: c.clause_id },
                    leaf: !c.children?.length,
                    children: (c.children ?? []).map(build)
                });
                node.children = d.clauses.map(build);
                if (this.selected.includes(node)) this.selected = [...this.selected, ...this.flatten(node.children)];
            });
    }

    private flatten(list: TreeNode[]): TreeNode[] {
        return list.flatMap((n) => [n, ...this.flatten(n.children ?? [])]);
    }

    /** What is ticked, as the API takes it: a ticked node whose parent is ticked too is covered by the parent. */
    get picks(): { documents: number[]; sections: number[]; clauses: number[]; any: boolean } {
        const keys = new Set(this.selected.map((n) => n.key));
        const top = this.selected.filter((n) => !(n.parent && keys.has(n.parent.key)));
        const documents = top.filter((n) => n.data?.type === 'doc').map((n) => n.data.id);
        const sections = top.filter((n) => n.data?.type === 'clause' && !n.leaf).map((n) => n.data.id);
        const clauses = top.filter((n) => n.data?.type === 'clause' && n.leaf).map((n) => n.data.id);
        return { documents, sections, clauses, any: documents.length + sections.length + clauses.length > 0 };
    }

    get summary(): string {
        const p = this.picks;
        const part = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? '' : 's'}` : '');
        return [part(p.documents.length, 'whole policy'), part(p.sections.length, 'section'), part(p.clauses.length, 'clause')].filter(Boolean).join(', ').replace('whole policys', 'whole policies') || 'Nothing ticked yet';
    }

    check(): void {
        const p = this.picks;
        this.checking = true;
        this.error = null;
        this.api
            .recheck(this.findingId, { by: this.who, documents: p.documents, sections: p.sections, clauses: p.clauses })
            .pipe(finalize(() => (this.checking = false)))
            .subscribe({ next: (r) => (this.result = r), error: (e) => (this.error = e?.error?.detail ?? 'The check could not be run.') });
    }

    closeCovered(): void {
        if (!this.result) return;
        this.saving = true;
        this.api
            .decide(this.findingId, { kind: 'override', by: this.who, pick: 'already_covered', note: `Checked again: covered by ${this.result.note}` })
            .pipe(finalize(() => (this.saving = false)))
            .subscribe({
                next: () => {
                    this.visible = false;
                    this.visibleChange.emit(false);
                    this.decided.emit();
                },
                error: (e) => (this.error = e?.error?.detail ?? 'The decision could not be saved.')
            });
    }

    tone(v: string): 'success' | 'warn' | 'danger' | 'secondary' {
        return v === 'covered' ? 'success' : v === 'partial' ? 'warn' : v === 'gap' || v === 'conflict' ? 'danger' : 'secondary';
    }

    private get who(): string {
        return this.currentUser.profile()?.name ?? 'Unknown user';
    }
}
