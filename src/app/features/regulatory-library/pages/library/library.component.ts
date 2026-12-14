import { Component, OnInit, inject, signal } from '@angular/core';
import { AuthService } from '@/core/services/auth.service';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { LibraryNode } from '../../models/regulatory.model';
import { CrawlerApiService } from '../../services/crawler-api.service';
import { LibraryTreeService } from '../../services/library-tree.service';
import { fmtNumber } from '../../utils/display';

/** One country on the landing page: its folder, its regulator folders and its stored total. */
export interface CountryCard {
    node: LibraryNode;
    regulators: LibraryNode[];
    /** Regulations stored for the country (`GET /regulations`), null until known. */
    total: number | null;
}

/**
 * Compliance Library landing: one card per country (with its stored total) and a tile per regulator
 * (crawler mark). A tile opens the regulator in Library Details (`library/browse/:categoryId`).
 * The totals come from one `GET /regulations?limit=1`; there is no call per regulator, because the
 * suite gateway allows a sign-in 60 crawler calls a minute and 44 regulators would use them up
 * before Library Details could load (docs/11 section 6).
 */
@Component({
    selector: 'app-library',
    standalone: true,
    imports: [CommonModule, RouterModule, ButtonModule, TooltipModule],
    templateUrl: './library.component.html'
})
export class LibraryComponent implements OnInit {
    private tree = inject(LibraryTreeService);
    private api = inject(CrawlerApiService);
    readonly canAdd = inject(AuthService).hasPermission(PERMISSIONS.uc2RegulationAdd);
    private router = inject(Router);

    readonly countries = signal<CountryCard[]>([]);
    readonly loadingRoots = signal(true);
    readonly loadError = signal<string | null>(null);
    /** Display names (lower-cased) of the regulators the crawler keeps up to date. */
    readonly crawled = signal<Set<string>>(new Set());

    readonly fmtNumber = fmtNumber;

    ngOnInit(): void {
        this.loadRoots();
    }

    /** `refresh` drops every cached folder and total and re-reads. */
    loadRoots(refresh = false): void {
        if (refresh) {
            this.tree.clear();
            this.countries.set([]);
        }
        this.loadingRoots.set(true);
        this.loadError.set(null);
        this.tree.getRoots().subscribe({
            next: (roots) => {
                if (!roots.length) {
                    this.countries.set([]);
                    this.loadingRoots.set(false);
                    return;
                }
                forkJoin(roots.map((root) => this.tree.getChildren(root).pipe(catchError(() => of([] as LibraryNode[]))))).subscribe((childLists) => {
                    const cards: CountryCard[] = roots.map((node, i) => ({ node, regulators: childLists[i].filter((c) => c.kind === 'folder' && !c.leaf), total: null }));
                    this.countries.set(cards);
                    this.loadingRoots.set(false);
                    this.loadTotals();
                });
            },
            error: (err) => {
                this.loadError.set(err?.message ?? 'The crawler API did not answer.');
                this.loadingRoots.set(false);
            }
        });
        this.api.regulators().subscribe({
            next: (r) => this.crawled.set(new Set(Object.values(r.regulators).map((e) => e.display.toLowerCase()))),
            error: () => this.crawled.set(new Set())
        });
    }

    /** Country totals in one call (the response groups the library by country). */
    private loadTotals(): void {
        this.api
            .regulations({ limit: 1 })
            .pipe(map((r) => Object.fromEntries(Object.entries(r.data).map(([country, g]) => [country, g.total]))))
            .subscribe({
                next: (byCountry) => this.countries.update((list) => list.map((c) => ({ ...c, total: byCountry[c.node.title] ?? 0 }))),
                error: () => undefined
            });
    }

    isCrawled(node: LibraryNode): boolean {
        return this.crawled().has(node.title.toLowerCase());
    }

    plural(n: number, word: string): string {
        return `${fmtNumber(n)} ${n === 1 ? word : word + 's'}`;
    }

    open(node: LibraryNode): void {
        if (node.categoryId == null) return;
        this.router.navigate(['/regulatory/library/browse', node.categoryId]);
    }
}
