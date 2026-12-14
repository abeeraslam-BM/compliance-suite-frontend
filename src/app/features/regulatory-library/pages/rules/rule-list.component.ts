import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { TableModule, TableLazyLoadEvent } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SelectModule } from 'primeng/select';
import { MultiSelectModule } from 'primeng/multiselect';
import { InputTextModule } from 'primeng/inputtext';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { DatePickerModule } from 'primeng/datepicker';
import { TooltipModule } from 'primeng/tooltip';
import { Regulation, RegulationsSort, RegulatorEntry } from '../../models/regulatory.model';
import { CrawlerApiService } from '../../services/crawler-api.service';
import { acronymOf, fmtDate, fmtDateTime, fmtNumber, toIsoDate } from '../../utils/display';

interface Option {
    label: string;
    value: string;
}

/** A regulation with the country the API grouped it under. */
interface RuleRow extends Regulation {
    country: string;
}

/** The filters, sort and page size a user can keep as their view of the list. */
interface RuleListView {
    country: string | null;
    regulators: string[];
    search: string;
    publishedFrom: string | null;
    publishedTo: string | null;
    sortField: string | null;
    sortOrder: 1 | -1;
    pageSize: number;
}

const VIEW_KEY = 'uc02.rule-list-view.v1';
const DEFAULT_VIEW: RuleListView = { country: null, regulators: [], search: '', publishedFrom: null, publishedTo: null, sortField: null, sortOrder: -1, pageSize: 25 };

const EXPORT_COLUMNS: { header: string; value: (r: RuleRow) => string | null | undefined }[] = [
    { header: 'Reference', value: (r) => r.reference_no || r.ref_key },
    { header: 'Title', value: (r) => r.title },
    { header: 'Country', value: (r) => r.country },
    { header: 'Regulator', value: (r) => r.regulator },
    { header: 'Folder', value: (r) => r.category_title || r.category },
    { header: 'Published', value: (r) => (r.published_date ? r.published_date.slice(0, 10) : '') },
    { header: 'Captured', value: (r) => (r.created_at ? r.created_at.slice(0, 10) : '') },
    { header: 'Last updated', value: (r) => (r.updated_at ? r.updated_at.slice(0, 10) : '') },
    { header: 'Source page', value: (r) => r.source_page_url },
    { header: 'Document', value: (r) => r.document_url },
    { header: 'Record id', value: (r) => String(r.id) }
];

/**
 * Compliance Rule List: every regulation as a flat, paged table, the list view of the same records
 * the library files by folder.
 * Paging and the country and regulator filters are served by GET /regulations, which orders by
 * capture date and has no search, date or sort parameter. The text search, the published-date
 * range and column sorting therefore work on the page already loaded. Rows can be ticked across
 * pages and exported to CSV; the filters, sort and page size can be kept as a saved view in the
 * browser.
 */
@Component({
    selector: 'app-rule-list',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterModule, ButtonModule, TableModule, TagModule, SelectModule, MultiSelectModule, InputTextModule, IconFieldModule, InputIconModule, DatePickerModule, TooltipModule],
    templateUrl: './rule-list.component.html'
})
export class RuleListComponent implements OnInit {
    private api = inject(CrawlerApiService);
    private router = inject(Router);
    private messages = inject(MessageService);

    readonly rows = signal<RuleRow[]>([]);
    readonly total = signal(0);
    readonly loading = signal(false);
    readonly error = signal<string | null>(null);
    readonly pageSizes = [10, 25, 50, 100];
    readonly countryTotals = signal<{ country: string; total: number }[]>([]);

    readonly countries = signal<Option[]>([]);
    readonly regulators = signal<Option[]>([]);
    /** The regulator folder names under the chosen country (its child folders in the tree), null = every regulator. */
    private readonly countryRegulators = signal<Set<string> | null>(null);
    private readonly countryFolderIds = new Map<string, number>();
    private readonly countryRegulatorCache = new Map<string, Set<string>>();
    /** The regulator filter's options: narrowed to the chosen country, every regulator when none is chosen. */
    readonly regulatorOptions = computed(() => {
        const set = this.countryRegulators();
        const all = this.regulators();
        return set?.size ? all.filter((o) => set.has(o.value)) : all;
    });

    // the filters, as plain fields for ngModel; `view` mirrors them so computeds re-run
    country: string | null = null;
    selectedRegulators: string[] = [];
    search = '';
    publishedRange: (Date | null)[] | null = null;
    pageSize = DEFAULT_VIEW.pageSize;
    readonly view = signal<RuleListView>(this.readView());
    readonly viewSaved = signal(this.hasSavedView());

    selected: RuleRow[] = [];
    readonly selectedCount = signal(0);

    private lastEvent: TableLazyLoadEvent = { first: 0, rows: DEFAULT_VIEW.pageSize };

    /** The page as the API returned it: search, date range and sort were applied there, across every row. */
    readonly filtered = computed(() => this.rows());

    /** Typing in the search box re-queries after a short pause, not on every key. */
    private readonly searchInput = new Subject<string>();

    readonly fmtDate = fmtDate;
    readonly fmtDateTime = fmtDateTime;
    readonly fmtNumber = fmtNumber;
    readonly acronymOf = acronymOf;

    constructor() {
        this.applyView(this.view());
        this.searchInput.pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed()).subscribe(() => {
            this.lastEvent = { ...this.lastEvent, first: 0 };
            this.fetch();
        });
    }

    ngOnInit(): void {
        this.api.rootCategories().subscribe((r) => {
            this.countries.set(r.data.map((c) => ({ label: c.title, value: c.title })));
            for (const c of r.data) this.countryFolderIds.set(c.title, c.compliancecategory_id);
            if (this.country) this.narrowRegulators(this.country);
        });
        this.api.regulators().subscribe((r) => {
            // The option value is the display name, not the key: GET /regulations?regulator= matches the stored
            // regulator name, which is the display name, and a quarter of the keys (CBB, MOE, MOIC, ...) find nothing.
            const entries = Object.entries(r.regulators) as [string, RegulatorEntry][];
            this.regulators.set(entries.map(([, e]) => ({ label: e.display, value: e.display })).sort((a, b) => a.label.localeCompare(b.label)));
            // a view saved before 10 Dec 2026 holds keys; translate them so the saved filter still finds its records
            const displayOf = new Map(entries.map(([key, e]) => [key, e.display]));
            const translated = this.selectedRegulators.map((v) => displayOf.get(v) ?? v);
            if (translated.some((v, i) => v !== this.selectedRegulators[i])) {
                this.selectedRegulators = translated;
                this.view.update((v) => ({ ...v, regulators: translated }));
                this.fetch();
            }
        });
    }

    // ── table events ────────────────────────────────────────────────────

    onLazyLoad(event: TableLazyLoadEvent): void {
        const pageChanged = event.first !== this.lastEvent.first || event.rows !== this.lastEvent.rows;
        this.lastEvent = event;
        if (event.rows) this.pageSize = event.rows;
        const sortField = typeof event.sortField === 'string' ? event.sortField : null;
        const sortOrder = event.sortOrder === 1 ? 1 : -1;
        const sortChanged = sortField !== this.view().sortField || sortOrder !== this.view().sortOrder;
        this.view.update((v) => ({ ...v, sortField, sortOrder, pageSize: event.rows ?? v.pageSize }));
        // a header click re-queries: the API sorts every matching row, then pages
        if (pageChanged || sortChanged || !this.rows().length) this.fetch();
    }

    /** Country picked or cleared: the regulator options follow it, a ticked regulator outside it is dropped. */
    onCountryChange(): void {
        if (!this.country) {
            this.countryRegulators.set(null);
            this.applyFilters();
            return;
        }
        this.narrowRegulators(this.country, () => this.applyFilters());
        this.applyFilters();
    }

    private narrowRegulators(country: string, then?: () => void): void {
        const apply = (set: Set<string>) => {
            this.countryRegulators.set(set);
            if (set.size && this.selectedRegulators.some((v) => !set.has(v))) {
                this.selectedRegulators = this.selectedRegulators.filter((v) => set.has(v));
                then?.();
            }
        };
        const cached = this.countryRegulatorCache.get(country);
        if (cached) return apply(cached);
        const id = this.countryFolderIds.get(country);
        if (id == null) return;
        this.api.childCategories(id).subscribe({
            next: (r) => {
                const set = new Set(r.data.map((c) => c.title));
                this.countryRegulatorCache.set(country, set);
                if (this.country === country) apply(set);
            },
            error: () => undefined
        });
    }

    applyFilters(): void {
        this.view.update((v) => ({ ...v, country: this.country, regulators: [...this.selectedRegulators] }));
        this.lastEvent = { ...this.lastEvent, first: 0 };
        this.fetch();
    }

    onSearch(value: string): void {
        this.search = value;
        this.view.update((v) => ({ ...v, search: value }));
        this.searchInput.next(value.trim());
    }

    onPublishedRange(): void {
        const [from, to] = this.publishedRange ?? [];
        const publishedFrom = toIsoDate(from);
        const publishedTo = toIsoDate(to);
        const changed = publishedFrom !== this.view().publishedFrom || publishedTo !== this.view().publishedTo;
        this.view.update((v) => ({ ...v, publishedFrom, publishedTo }));
        if (changed) {
            this.lastEvent = { ...this.lastEvent, first: 0 };
            this.fetch();
        }
    }

    clearFilters(): void {
        this.country = null;
        this.countryRegulators.set(null);
        this.selectedRegulators = [];
        this.search = '';
        this.publishedRange = null;
        this.view.update((v) => ({ ...v, search: '', publishedFrom: null, publishedTo: null }));
        this.applyFilters();
    }

    onSelectionChange(rows: RuleRow[]): void {
        this.selected = rows;
        this.selectedCount.set(rows.length);
    }

    clearSelection(): void {
        this.onSelectionChange([]);
    }

    open(reg: Regulation): void {
        this.router.navigate(['/regulatory/library', reg.id]);
    }

    // ── saved view ──────────────────────────────────────────────────────

    saveView(): void {
        try {
            localStorage.setItem(VIEW_KEY, JSON.stringify(this.view()));
            this.viewSaved.set(true);
            this.messages.add({ severity: 'success', summary: 'View saved', detail: 'This browser opens the rule list with these filters, sort and page size.' });
        } catch {
            this.messages.add({ severity: 'warn', summary: 'View not saved', detail: 'Browser storage is not available.' });
        }
    }

    resetView(): void {
        try {
            localStorage.removeItem(VIEW_KEY);
        } catch {
            // storage blocked: the in-memory view is reset all the same
        }
        this.viewSaved.set(false);
        this.view.set({ ...DEFAULT_VIEW });
        this.applyView(this.view());
        this.lastEvent = { first: 0, rows: this.pageSize };
        this.fetch();
    }

    // ── export ──────────────────────────────────────────────────────────

    /** CSV of the ticked rows, or of the page as shown when nothing is ticked. UTF-8 with a BOM so Excel reads it. */
    exportCsv(): void {
        const rows = this.selected.length ? this.selected : this.filtered();
        if (!rows.length) return;
        const cell = (v: string | null | undefined) => `"${(v ?? '').toString().replace(/"/g, '""')}"`;
        const lines = [EXPORT_COLUMNS.map((c) => cell(c.header)).join(','), ...rows.map((r) => EXPORT_COLUMNS.map((c) => cell(c.value(r))).join(','))];
        const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `compliance-rules-${toIsoDate(new Date())}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        this.messages.add({ severity: 'success', summary: 'Exported', detail: `${rows.length} ${rows.length === 1 ? 'regulation' : 'regulations'} written to ${a.download}.` });
    }

    // ── internals ───────────────────────────────────────────────────────

    private fetch(): void {
        this.loading.set(true);
        this.error.set(null);
        const offset = this.lastEvent.first ?? 0;
        const limit = this.lastEvent.rows ?? this.pageSize;
        const v = this.view();
        this.api
            .regulations({
                country: this.country,
                regulators: this.selectedRegulators,
                limit,
                offset,
                q: v.search,
                publishedFrom: v.publishedFrom,
                publishedTo: v.publishedTo,
                sort: (v.sortField as RegulationsSort | null) ?? null,
                order: v.sortOrder === 1 ? 'asc' : 'desc'
            })
            .subscribe({
            next: (r) => {
                // the response groups by country; the API's order is kept by sorting the page the way it was asked for
                const rows: RuleRow[] = [];
                const totals: { country: string; total: number }[] = [];
                for (const [country, group] of Object.entries(r.data)) {
                    totals.push({ country, total: group.total });
                    rows.push(...group.regulations.map((reg) => ({ ...reg, country })));
                }
                rows.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
                this.rows.set(rows);
                this.countryTotals.set(totals.sort((a, b) => b.total - a.total));
                this.total.set(r.pagination.total);
                this.loading.set(false);
            },
            error: (err) => {
                this.error.set(err?.error?.detail ?? err?.message ?? 'The crawler API did not answer.');
                this.loading.set(false);
            }
        });
    }

    /** Copies a view into the ngModel fields the controls are bound to. */
    private applyView(v: RuleListView): void {
        this.country = v.country;
        this.selectedRegulators = [...v.regulators];
        this.search = v.search;
        this.publishedRange = v.publishedFrom || v.publishedTo ? [v.publishedFrom ? new Date(v.publishedFrom) : null, v.publishedTo ? new Date(v.publishedTo) : null] : null;
        this.pageSize = v.pageSize;
    }

    private hasSavedView(): boolean {
        try {
            return localStorage.getItem(VIEW_KEY) !== null;
        } catch {
            return false;
        }
    }

    private readView(): RuleListView {
        try {
            const raw = localStorage.getItem(VIEW_KEY);
            if (!raw) return { ...DEFAULT_VIEW };
            const p = JSON.parse(raw) as Partial<RuleListView>;
            return {
                country: p.country ?? null,
                regulators: Array.isArray(p.regulators) ? p.regulators : [],
                search: typeof p.search === 'string' ? p.search : '',
                publishedFrom: p.publishedFrom ?? null,
                publishedTo: p.publishedTo ?? null,
                sortField: p.sortField ?? null,
                sortOrder: p.sortOrder === 1 ? 1 : -1,
                pageSize: this.pageSizes.includes(p.pageSize as number) ? (p.pageSize as number) : DEFAULT_VIEW.pageSize
            };
        } catch {
            return { ...DEFAULT_VIEW };
        }
    }
}
