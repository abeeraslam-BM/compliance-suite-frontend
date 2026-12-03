import { Component, ElementRef, EventEmitter, Input, OnChanges, Output, SimpleChanges, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { finalize } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { ComplianceApiService, flatten, withoutDropped } from '../services/compliance-api.service';
import { ClauseAction, ClauseNodeComponent } from './clause-node.component';
import { Clause, DocDetail, PageInfo, PageRegion } from '../models/library.model';

/** The original pages beside the clause tree. Clicking a clause marks it on its page. */
@Component({
    selector: 'app-pc-clause-viewer',
    standalone: true,
    imports: [CommonModule, ButtonModule, ClauseNodeComponent],
    templateUrl: './clause-viewer.component.html'
})
export class ClauseViewerComponent implements OnChanges {
    private api = inject(ComplianceApiService);

    @Input({ required: true }) detail!: DocDetail;
    @Input() editable = false;
    @Input() editingId: number | null = null;
    @Input() busyId: number | null = null;
    @Input() focusClauseId: number | null = null;
    @Input() height = 'calc(100dvh - 22rem)';
    @Output() action = new EventEmitter<ClauseAction>();

    @ViewChild('pagesPanel') pagesPanel?: ElementRef<HTMLElement>;

    clauses: Clause[] = [];
    pageInfo: PageInfo | null = null;
    pagesLoading = false;
    collapsed = new Set<number>();
    locatedId: number | null = null;
    regions: PageRegion[] = [];
    private loadedFor: number | null = null;

    ngOnChanges(changes: SimpleChanges): void {
        if (changes['detail'] || changes['editable']) {
            this.clauses = !this.detail ? [] : this.editable ? this.detail.clauses : withoutDropped(this.detail.clauses);
        }
        const id = this.detail?.document.document_id;
        if (changes['detail'] && id && id !== this.loadedFor) {
            this.loadedFor = id;
            this.pageInfo = null;
            this.locatedId = null;
            this.regions = [];
            this.collapsed = new Set();
            this.pagesLoading = true;
            this.api
                .pages(id)
                .pipe(finalize(() => (this.pagesLoading = false)))
                .subscribe((info) => {
                    this.pageInfo = info;
                    if (this.focusClauseId) setTimeout(() => this.focus(this.focusClauseId!));
                });
        }
    }

    get pageNumbers(): number[] {
        return Array.from({ length: this.pageInfo?.count ?? 0 }, (_, i) => i + 1);
    }

    pageUrl(page: number): string {
        return this.api.pageUrl(this.detail.document.document_id, page);
    }

    regionsOn(page: number): PageRegion[] {
        return this.regions.filter((r) => r.page === page);
    }

    expandAll(expand: boolean): void {
        this.collapsed = expand
            ? new Set()
            : new Set(
                  flatten(this.detail.clauses)
                      .filter((c) => c.children.length)
                      .map((c) => c.clause_id)
              );
    }

    onAction(event: ClauseAction): void {
        const id = event.clause.clause_id;
        if (event.kind === 'toggle') {
            this.collapsed.has(id) ? this.collapsed.delete(id) : this.collapsed.add(id);
            this.collapsed = new Set(this.collapsed);
        } else if (event.kind === 'locate') {
            this.locate(id);
        } else {
            this.action.emit(event);
        }
    }

    focus(clauseId: number): void {
        this.locate(clauseId);
        document.getElementById(`pc-clause-${clauseId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    private locate(clauseId: number): void {
        this.locatedId = clauseId;
        this.regions = [];
        this.scrollTo(this.pageInfo?.clause_pages[clauseId], 0);
        this.api.locate(this.detail.document.document_id, clauseId).subscribe((loc) => {
            if (this.locatedId !== clauseId) return; // another clause was clicked meanwhile
            this.regions = loc.regions;
            if (loc.regions[0]) this.scrollTo(loc.regions[0].page, loc.regions[0].y0);
        });
    }

    private scrollTo(page: number | undefined, y: number): void {
        const panel = this.pagesPanel?.nativeElement;
        const target = page ? panel?.querySelector<HTMLElement>(`[data-page="${page}"]`) : null;
        const image = target?.querySelector<HTMLElement>('[data-page-image]');
        if (!panel || !target || !image) return;
        panel.scrollTo({ top: target.offsetTop + image.offsetTop + y * image.clientHeight - 48, behavior: 'smooth' });
    }
}
