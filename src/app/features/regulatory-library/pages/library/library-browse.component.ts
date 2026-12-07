import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TabsModule } from 'primeng/tabs';
import { TooltipModule } from 'primeng/tooltip';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { RegulationAnalysesComponent } from '@/features/analysis/components/regulation-analyses/regulation-analyses.component';
import { DocumentViewerComponent } from '../../components/document-viewer/document-viewer.component';
import { LibraryTreeComponent } from '../../components/library-tree/library-tree.component';
import { LibraryNode, Regulation, RegulationDetail, RegulationVersion } from '../../models/regulatory.model';
import { CrawlerApiService } from '../../services/crawler-api.service';
import { LibraryTreeService } from '../../services/library-tree.service';
import { apiErrorText, fmtDate, fmtDateTime, fmtNumber } from '../../utils/display';
import { DiffResult, diffLines } from '../../utils/text-diff';

const PAGE_SIZE = 15;

/**
 * Library Details: one folder of the library opened. Left, the country's tree; right, the
 * folder's sub-folders as tiles and its documents as a table (a document-holder category or a
 * regulation attached to the folder). Opening a document shows its record in place, with
 * previous/next through the folder and a link to the full record page.
 */
@Component({
    selector: 'app-library-browse',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, TableModule, TagModule, TabsModule, TooltipModule, DocumentViewerComponent, LibraryTreeComponent, RegulationAnalysesComponent],
    templateUrl: './library-browse.component.html'
})
export class LibraryBrowseComponent implements OnInit {
    private tree = inject(LibraryTreeService);
    private api = inject(CrawlerApiService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private destroyRef = inject(DestroyRef);

    readonly folder = signal<LibraryNode | null>(null);
    readonly country = computed(() => this.folder()?.path[0] ?? null);
    readonly loading = signal(true);
    readonly error = signal<string | null>(null);
    readonly subfolders = signal<LibraryNode[]>([]);
    readonly documents = signal<LibraryNode[]>([]);
    /** The regulation behind each document node, filled page by page (null = holder is empty). */
    readonly rowInfo = signal<Record<string, Regulation | null>>({});
    readonly showTree = signal(true);

    readonly selectedDoc = signal<LibraryNode | null>(null);
    readonly record = signal<RegulationDetail | null>(null);
    readonly loadingRecord = signal(false);
    readonly recordError = signal<string | null>(null);
    /** Stored versions of the opened record, newest first (`GET /regulation/{id}/versions`). */
    readonly versions = signal<RegulationVersion[]>([]);
    readonly loadingVersions = signal(false);
    /** Newest version against the one before it, when there are two or more. */
    readonly versionDiff = computed<DiffResult | null>(() => {
        const v = this.versions();
        return v.length >= 2 ? diffLines(v[1].content_text, v[0].content_text) : null;
    });
    readonly docIndex = computed(() => {
        const doc = this.selectedDoc();
        return doc ? this.documents().findIndex((d) => d.id === doc.id) : -1;
    });
    /** Path the tree opens along: the selected document, else the folder. */
    readonly treePath = computed(() => this.selectedDoc()?.path ?? this.folder()?.path ?? []);
    readonly treeSelectedId = computed(() => this.selectedDoc()?.id ?? this.folder()?.id ?? null);

    readonly fmtDate = fmtDate;
    readonly fmtDateTime = fmtDateTime;

    ngOnInit(): void {
        this.route.paramMap
            .pipe(
                takeUntilDestroyed(this.destroyRef),
                switchMap((params) => {
                    const id = Number(params.get('categoryId'));
                    this.loading.set(true);
                    this.error.set(null);
                    this.selectedDoc.set(null);
                    this.record.set(null);
                    if (!id) return of(null);
                    return this.tree.findFolder(id).pipe(catchError(() => of(null)));
                })
            )
            .subscribe((folder) => {
                if (!folder) {
                    this.error.set('This folder is not in the library.');
                    this.loading.set(false);
                    return;
                }
                this.folder.set(folder);
                this.loadChildren(folder);
            });
    }

    private loadChildren(folder: LibraryNode): void {
        this.tree.classify(folder).subscribe({
            next: (contents) => {
                this.subfolders.set(contents.folders);
                this.documents.set(contents.documents);
                this.rowInfo.update((m) => ({ ...m, ...contents.regulations }));
                this.loading.set(false);
                this.loadRows(0);
            },
            error: (err) => {
                this.error.set(apiErrorText(err));
                this.loading.set(false);
            }
        });
    }

    /** Fetch the regulation behind each document on the page starting at `first`. */
    loadRows(first: number): void {
        for (const doc of this.documents().slice(first, first + PAGE_SIZE)) {
            if (doc.id in this.rowInfo()) continue;
            if (doc.kind === 'regulation') {
                this.rowInfo.update((m) => ({ ...m, [doc.id]: doc.regulation ?? null }));
                continue;
            }
            this.tree.getRegulationOf(doc).subscribe({
                next: (reg) => this.rowInfo.update((m) => ({ ...m, [doc.id]: reg })),
                error: () => this.rowInfo.update((m) => ({ ...m, [doc.id]: null }))
            });
        }
    }

    onPage(event: { first?: number }): void {
        this.loadRows(event.first ?? 0);
    }

    info(doc: LibraryNode): Regulation | null | undefined {
        return this.rowInfo()[doc.id];
    }

    /** First 220 characters of the document, tags stripped, for the table. */
    snippet(reg: Regulation | null | undefined): string {
        const html = reg?.document_html;
        if (!html) return '';
        const text = html
            .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/\s+/g, ' ')
            .trim();
        return text.length > 220 ? text.slice(0, 220) + '…' : text;
    }

    isCrawled(reg: Regulation | RegulationDetail | null | undefined): boolean {
        return !!reg && (reg.source_system ?? '').toUpperCase() !== 'MANUAL';
    }

    onTreeNode(ev: { node: LibraryNode; document: boolean }): void {
        if (ev.document) this.openDocument(ev.node);
        else this.openFolder(ev.node);
    }

    openFolder(node: LibraryNode): void {
        if (node.categoryId == null) return;
        this.router.navigate(['/regulatory/library/browse', node.categoryId]);
    }

    /** "1 PDF" / "1 file" / "—" for the Details card, from the document link. */
    fileLabel(reg: RegulationDetail): string {
        const url = reg.document_url ?? '';
        if (!url) return '—';
        if (/\.pdf(\?|#|$)/i.test(url)) return '1 PDF';
        if (/\.(docx?|xlsx?|pptx?)(\?|#|$)/i.test(url)) return '1 file';
        return 'Web page';
    }

    readonly fmtNumber = fmtNumber;

    openDocument(doc: LibraryNode): void {
        this.selectedDoc.set(doc);
        this.record.set(null);
        this.recordError.set(null);
        this.versions.set([]);
        this.loadingRecord.set(true);
        this.tree
            .getRegulationOf(doc)
            .pipe(switchMap((reg) => (reg ? this.api.regulation(reg.id) : of(null))))
            .subscribe({
                next: (detail) => {
                    if (!detail) this.recordError.set('This entry holds no regulation record.');
                    this.record.set(detail);
                    this.loadingRecord.set(false);
                    if (detail) this.loadVersions(detail.id);
                },
                error: (err) => {
                    this.recordError.set(apiErrorText(err));
                    this.loadingRecord.set(false);
                }
            });
    }

    /** Versions with their text, newest first; a failure leaves the tab empty but the record shown. */
    private loadVersions(id: number): void {
        this.loadingVersions.set(true);
        this.api.versions(id, true).subscribe({
            next: (r) => {
                this.versions.set(r.versions);
                this.loadingVersions.set(false);
            },
            error: () => this.loadingVersions.set(false)
        });
    }

    closeDocument(): void {
        this.selectedDoc.set(null);
        this.record.set(null);
        this.versions.set([]);
    }

    step(delta: number): void {
        const i = this.docIndex() + delta;
        const docs = this.documents();
        if (i < 0 || i >= docs.length) return;
        this.openDocument(docs[i]);
    }

    backToLibrary(): void {
        this.router.navigate(['/regulatory/library']);
    }

    docPath(): LibraryNode[] {
        return this.folder()?.path ?? [];
    }
}
