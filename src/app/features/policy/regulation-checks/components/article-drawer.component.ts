import { Component, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DrawerModule } from 'primeng/drawer';
import { RegulationArticle } from '../models/regulation-check.model';
import { RegulationCheckApiService } from '../services/regulation-check-api.service';

/** Side panel with the regulation's own article behind a duty, the duty's words marked. */
@Component({
    selector: 'app-pc-article-drawer',
    standalone: true,
    imports: [CommonModule, DrawerModule],
    template: `
        <p-drawer [(visible)]="visible" position="right" [style]="{ width: 'min(40rem, 95vw)' }" header="Regulation article">
            @if (loading) {
                <div class="flex items-center gap-2 py-8 text-surface-500"><i class="pi pi-spin pi-spinner"></i>Loading the article…</div>
            } @else {
                @if (article; as a) {
                    <div class="font-semibold text-surface-900 dark:text-surface-0">{{ a.label || a.reference }}</div>
                    @if (a.pages) {
                        <div class="text-xs text-surface-500 mt-1">
                            Page {{ a.pages[0] }}
                            @if (a.pages[1] !== a.pages[0]) {
                                – {{ a.pages[1] }}
                            }
                        </div>
                    }
                    <div class="mt-4 p-4 rounded-lg bg-surface-50 dark:bg-surface-800 leading-relaxed whitespace-pre-line text-surface-800 dark:text-surface-100" dir="auto">
                        @if (marked; as m) {
                            {{ m.before }}<mark class="bg-yellow-200 dark:bg-yellow-500/30 text-inherit rounded px-0.5">{{ m.quote }}</mark
                            >{{ m.after }}
                        } @else {
                            {{ a.text }}
                        }
                    </div>
                } @else {
                    <div class="text-surface-500 py-8">The text of this article isn't available.</div>
                }
            }
        </p-drawer>
    `
})
export class ArticleDrawerComponent {
    private api = inject(RegulationCheckApiService);

    @Input({ required: true }) checkId!: string;

    visible = false;
    loading = false;
    private articles: RegulationArticle[] = [];
    private loadedFor: string | null = null;
    private reference: string | null = null;
    private quote: string | null = null;

    show(reference: string, quote: string | null = null): void {
        this.reference = reference;
        this.quote = quote;
        this.visible = true;
        if (this.loadedFor === this.checkId) return;
        this.loading = true;
        this.api.articles(this.checkId).subscribe({
            next: (list) => {
                this.articles = list;
                this.loadedFor = this.checkId;
                this.loading = false;
            },
            error: () => (this.loading = false)
        });
    }

    get article(): RegulationArticle | undefined {
        return this.articles.find((a) => a.label === this.reference) ?? this.articles.find((a) => a.reference === this.reference);
    }

    get marked(): { before: string; quote: string; after: string } | null {
        const text = this.article?.text ?? '';
        const at = this.quote ? text.indexOf(this.quote) : -1;
        return at < 0 ? null : { before: text.slice(0, at), quote: this.quote!, after: text.slice(at + this.quote!.length) };
    }
}
