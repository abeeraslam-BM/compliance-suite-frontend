import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { Category, LibraryNode, Regulation } from '../models/regulatory.model';
import { CrawlerApiService } from './crawler-api.service';

/** How many document-holder children of one folder are checked for sub-folders. */
const CLASSIFY_CAP = 60;

/** A folder's children sorted for display; `regulations` holds the record behind each document already read (null = holder is empty). */
export interface FolderContents {
    folders: LibraryNode[];
    documents: LibraryNode[];
    regulations: Record<string, Regulation | null>;
}

/**
 * Read side of the library tree: country, regulator and category folders from /categories, the
 * regulations attached to a folder from /regulations/by-category, flattened into one node shape
 * and loaded level by level. A category of type "R" is a document holder (the crawler files each
 * document in a category of its own); it is marked `leaf` and shown as a regulation. Children
 * are cached per folder for the session; call clear() after a sync so the next read re-reads.
 */
@Injectable({ providedIn: 'root' })
export class LibraryTreeService {
    private api = inject(CrawlerApiService);
    private roots: LibraryNode[] | null = null;
    private childrenCache = new Map<string, LibraryNode[]>();
    private contentsCache = new Map<string, FolderContents>();

    clear(): void {
        this.roots = null;
        this.childrenCache.clear();
        this.contentsCache.clear();
    }

    /** The country folders. */
    getRoots(): Observable<LibraryNode[]> {
        if (this.roots) return of(this.roots);
        return this.api.rootCategories().pipe(
            map((r) => r.data.map((c) => this.folderNode(c, []))),
            tap((nodes) => (this.roots = nodes))
        );
    }

    /** A folder's sub-folders (document holders included, marked `leaf`) followed by the regulations attached to it. */
    getChildren(folder: LibraryNode): Observable<LibraryNode[]> {
        const cached = this.childrenCache.get(folder.id);
        if (cached) return of(cached);
        if (folder.kind !== 'folder' || folder.categoryId == null) return of([]);
        // CHG-032: a category the API flagged as childless is not asked for sub-folders (one call fewer per document)
        const subfolders = folder.hasChildren === false ? of([] as LibraryNode[]) : this.api.childCategories(folder.categoryId).pipe(map((r) => r.data.map((c) => this.folderNode(c, folder.path))));
        const regulations = folder.count ? this.api.regulationsByCategory(folder.categoryId).pipe(map((r) => r.data.map((reg) => this.regulationNode(reg, folder.path)))) : of([] as LibraryNode[]);
        return forkJoin([subfolders, regulations]).pipe(
            map(([f, r]) => [...f, ...r]),
            tap((nodes) => this.childrenCache.set(folder.id, nodes))
        );
    }

    /**
     * A folder's contents sorted into folders and documents. A type "F" child is a folder. A
     * type "R" child holds a document, but the crawler also stores a section's landing page on
     * the section category itself, so a type "R" child that has sub-folders counts as a folder
     * (its own page is listed inside it). Since CHG-032 the API says so itself (`has_children`,
     * `kind`), and no child is probed; against an older API the first CLASSIFY_CAP type "R"
     * children are checked with one children call each and the rest taken as documents.
     * Cached per folder.
     */
    classify(folder: LibraryNode): Observable<FolderContents> {
        const cached = this.contentsCache.get(folder.id);
        if (cached) return of(cached);
        return this.getChildren(folder).pipe(
            switchMap((children) => {
                const holders = children.filter((c) => c.kind === 'folder' && c.leaf);
                // a child the API has flagged needs no probe: several records on one category is the only folder case left
                const flagged = holders.filter((c) => c.hasChildren !== undefined);
                const probed = holders.filter((c) => c.hasChildren === undefined).slice(0, CLASSIFY_CAP);
                const probes$ = probed.length ? forkJoin(probed.map((n) => this.getChildren(n).pipe(catchError(() => of([] as LibraryNode[]))))) : of([] as LibraryNode[][]);
                return probes$.pipe(
                    map((lists) => {
                        // regulation: the record a probe read, null for a probed holder that is empty, undefined when nothing was read
                        const verdict = new Map<string, { isFolder: boolean; regulation: Regulation | null | undefined }>();
                        flagged.forEach((n) => verdict.set(n.id, { isFolder: (n.count ?? 0) > 1, regulation: undefined }));
                        probed.forEach((n, i) => {
                            const kids = lists[i];
                            const regs = kids.filter((k) => k.kind === 'regulation');
                            // sub-folders, or several records on one category: open it as a folder
                            verdict.set(n.id, { isFolder: kids.some((k) => k.kind === 'folder') || regs.length > 1, regulation: regs[0]?.regulation ?? null });
                        });
                        const contents: FolderContents = { folders: [], documents: [], regulations: {} };
                        for (const c of children) {
                            if (c.kind === 'regulation') {
                                contents.documents.push(c);
                                contents.regulations[c.id] = c.regulation ?? null;
                            } else if (!c.leaf) {
                                contents.folders.push(c);
                            } else {
                                const v = verdict.get(c.id);
                                if (v?.isFolder) contents.folders.push(c);
                                else {
                                    contents.documents.push(c);
                                    if (v && v.regulation !== undefined) contents.regulations[c.id] = v.regulation;
                                }
                            }
                        }
                        return contents;
                    })
                );
            }),
            tap((contents) => this.contentsCache.set(folder.id, contents))
        );
    }

    /** Regulations attached directly to a folder (the right-hand listing). */
    getRegulations(folder: LibraryNode): Observable<Regulation[]> {
        if (folder.kind !== 'folder' || folder.categoryId == null || !folder.count) return of([]);
        return this.api.regulationsByCategory(folder.categoryId).pipe(map((r) => r.data));
    }

    /** The regulation a document-holder folder (`leaf`) carries; null when it holds none. */
    getRegulationOf(node: LibraryNode): Observable<Regulation | null> {
        if (node.kind === 'regulation') return of(node.regulation ?? null);
        return this.getChildren(node).pipe(map((children) => children.find((c) => c.kind === 'regulation')?.regulation ?? null));
    }

    /**
     * The folder node for a category id, with its path from the country root. Countries and
     * regulators come from the cached levels; a deeper folder is reached by walking up through
     * `/categories/subtree/{id}` (one call per level) and then down through the cached children.
     */
    findFolder(categoryId: number): Observable<LibraryNode | null> {
        return this.getRoots().pipe(
            switchMap((roots) => {
                const root = roots.find((r) => r.categoryId === categoryId);
                if (root) return of(root);
                return this.ancestry(categoryId).pipe(switchMap((ids) => this.descend(roots, ids)));
            })
        );
    }

    /** Category ids from the root down to `categoryId`, inclusive; empty when a level is missing. */
    private ancestry(categoryId: number): Observable<number[]> {
        return this.api.category(categoryId).pipe(
            switchMap((c) => {
                if (!c) return of([] as number[]);
                if (c.parentid == null) return of([c.compliancecategory_id]);
                return this.ancestry(c.parentid).pipe(map((ids) => (ids.length ? [...ids, c.compliancecategory_id] : [])));
            })
        );
    }

    private descend(level: LibraryNode[], ids: number[]): Observable<LibraryNode | null> {
        if (!ids.length) return of(null);
        const node = level.find((n) => n.categoryId === ids[0]);
        if (!node) return of(null);
        if (ids.length === 1) return of(node);
        return this.getChildren(node).pipe(
            switchMap((children) =>
                this.descend(
                    children.filter((c) => c.kind === 'folder'),
                    ids.slice(1)
                )
            )
        );
    }

    private folderNode(c: Category, parentPath: LibraryNode[]): LibraryNode {
        const node: LibraryNode = {
            id: `C${c.compliancecategory_id}`,
            kind: 'folder',
            title: c.title,
            categoryId: c.compliancecategory_id,
            type: c.type,
            // CHG-032's kind settles it when present: a page that is also a folder opens as a folder
            leaf: c.kind ? c.kind === 'document' : c.type === 'R',
            hasChildren: c.has_children,
            count: c.regulation_count,
            depth: parentPath.length,
            path: []
        };
        node.path = [...parentPath, node];
        return node;
    }

    private regulationNode(reg: Regulation, parentPath: LibraryNode[]): LibraryNode {
        const node: LibraryNode = {
            id: `R${reg.id}`,
            kind: 'regulation',
            title: reg.title,
            regulationId: reg.id,
            depth: parentPath.length,
            path: [],
            regulation: reg
        };
        node.path = [...parentPath, node];
        return node;
    }
}
