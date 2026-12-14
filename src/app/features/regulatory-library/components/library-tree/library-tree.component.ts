import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TreeNode } from 'primeng/api';
import { Tree, TreeModule } from 'primeng/tree';
import { Observable, of } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { LibraryNode } from '../../models/regulatory.model';
import { LibraryTreeService } from '../../services/library-tree.service';

const DOC_ICON = 'document';
const FOLDER_ICON = 'folder';

/**
 * Lazy tree of one country: regulator folders, the regulator's own categories, then the
 * documents. A document-holder category (`leaf`) and a regulation attached to a folder are both
 * shown as a document (circle icon), never as a folder. Folders load their children on first
 * expand through LibraryTreeService; `expandTo` opens the tree along a path, `selectedId`
 * highlights a node.
 */
@Component({
    selector: 'app-library-tree',
    standalone: true,
    imports: [CommonModule, TreeModule],
    template: `
        <p-tree [value]="treeNodes" selectionMode="single" [(selection)]="selectedTreeNode" [lazy]="true" loadingMode="icon" (onNodeExpand)="onNodeExpand($event)" (onNodeSelect)="onNodeSelect($event)" (onNodeUnselect)="onNodeSelect($event)" class="w-full" styleClass="border-none text-sm">
            <ng-template let-node pTemplate="default">
                <div class="flex items-center gap-2 min-w-0 w-full py-0.5">
                    <i *ngIf="node.icon === DOC_ICON" class="pi pi-circle text-indigo-500 text-sm flex-shrink-0"></i>
                    <i *ngIf="node.icon !== DOC_ICON" class="pi pi-folder text-amber-500 text-base flex-shrink-0"></i>
                    <span class="text-sm text-surface-700 dark:text-surface-200 truncate block leading-tight min-w-0 flex-1" [class.font-medium]="node.icon !== DOC_ICON">{{ node.label }}</span>
                </div>
            </ng-template>
        </p-tree>
        <div *ngIf="!treeNodes.length" class="flex items-center justify-center py-8 text-surface-400 text-sm"><i class="pi pi-spin pi-spinner mr-2"></i>Loading folders</div>
    `,
    styles: [
        `
            :host ::ng-deep .p-tree,
            :host ::ng-deep .p-tree-root,
            :host ::ng-deep .p-tree-wrapper {
                overflow: visible !important;
                max-height: none !important;
            }
        `
    ]
})
export class LibraryTreeComponent implements OnChanges {
    /** The country node the tree starts from. */
    @Input() root: LibraryNode | null = null;
    @Input() selectedId: string | null = null;
    /** Path (root first) to open; the last node is selected. */
    @Input() expandTo: LibraryNode[] = [];
    /** The node clicked; `document` is true for a regulation or a document holder without sub-folders. */
    @Output() nodeSelected = new EventEmitter<{ node: LibraryNode; document: boolean }>();

    private service = inject(LibraryTreeService);
    @ViewChild(Tree) private tree?: Tree;

    /** Marker on a tree node that stands for a document (p-tree keeps `type` for template lookup). */
    readonly DOC_ICON = DOC_ICON;

    treeNodes: TreeNode[] = [];
    selectedTreeNode: TreeNode | null = null;

    ngOnChanges(changes: SimpleChanges): void {
        if (changes['root']) {
            this.treeNodes = this.root ? [this.toTreeNode(this.root, false)] : [];
        }
        if ((changes['root'] || changes['expandTo']) && this.treeNodes.length) {
            this.expandAlong(this.expandTo);
        } else if (changes['selectedId'] && this.treeNodes.length) {
            this.selectedTreeNode = this.find(this.treeNodes, this.selectedId);
        }
    }

    /** A click on the label: a folder opens or closes like its arrow (a second click on the selected node arrives as unselect; the selection is kept). */
    onNodeSelect(event: { node: TreeNode }): void {
        const node = event.node;
        if (!node.data) return;
        this.selectedTreeNode = node;
        if (this.tree) this.tree.selection = node; // the unselect click cleared it inside p-tree; the binding alone does not put it back
        const document = node.icon === DOC_ICON;
        if (!document) {
            node.expanded = !node.expanded;
            if (node.expanded && !node.children?.length) this.load(node).subscribe();
        }
        this.nodeSelected.emit({ node: node.data as LibraryNode, document });
    }

    onNodeExpand(event: { node: TreeNode }): void {
        if (event.node.children?.length) return;
        this.load(event.node).subscribe();
    }

    /** Open every folder on `path` (loading as needed) and select its last node. */
    private expandAlong(path: LibraryNode[]): void {
        const rootNode = this.treeNodes[0];
        if (!rootNode || !path.length) return;
        const step = (current: TreeNode, index: number): void => {
            current.expanded = !current.leaf;
            if (index >= path.length) {
                this.selectedTreeNode = current;
                if (!current.leaf && !current.children?.length) this.load(current).subscribe();
                return;
            }
            const next = () => {
                const child = (current.children ?? []).find((c) => c.data?.id === path[index].id);
                if (child) step(child, index + 1);
                else this.selectedTreeNode = this.find(this.treeNodes, this.selectedId);
            };
            if (current.leaf) return;
            if (current.children?.length) next();
            else this.load(current).subscribe(() => next());
        };
        step(rootNode, 1);
    }

    private load(node: TreeNode): Observable<void> {
        const data = node.data as LibraryNode | undefined;
        if (!data || data.kind !== 'folder') return of(undefined);
        node.loading = true;
        return this.service.classify(data).pipe(
            tap((contents) => {
                node.children = [...contents.folders.map((c) => this.toTreeNode(c, false)), ...contents.documents.map((c) => this.toTreeNode(c, true))];
                node.leaf = node.children.length === 0;
                node.loading = false;
            }),
            map(() => undefined)
        );
    }

    private toTreeNode(n: LibraryNode, document: boolean): TreeNode {
        return { key: n.id, label: n.title, data: n, leaf: document, icon: document ? DOC_ICON : FOLDER_ICON, expanded: false, children: [] };
    }

    private find(nodes: TreeNode[], id: string | null): TreeNode | null {
        if (!id) return null;
        for (const n of nodes) {
            if (n.key === id) return n;
            const hit = this.find(n.children ?? [], id);
            if (hit) return hit;
        }
        return null;
    }
}
