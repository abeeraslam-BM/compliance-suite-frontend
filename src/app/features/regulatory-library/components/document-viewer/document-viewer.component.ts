import { Component, Input, OnChanges, SimpleChanges, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

/**
 * Shows a stored regulation document without ever running it. The HTML is reduced to content
 * (scripts, forms, embedded objects, external resource links and event handlers removed) and then
 * rendered inside an iframe with an empty sandbox and a content-security policy that blocks every
 * network request, so nothing in a captured page can execute or load remote content. This is the
 * display side of security change 002 (display sandbox) of the UC-02 repository, ported to Angular.
 */
@Component({
    selector: 'app-document-viewer',
    standalone: true,
    imports: [CommonModule],
    template: `
        <div class="rounded-lg border border-surface-200 dark:border-surface-700 overflow-hidden bg-white">
            <div class="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-surface-50 dark:bg-surface-800 border-b border-surface-200 dark:border-surface-700">
                <span class="text-surface-500">
                    <i class="pi pi-shield mr-1"></i>Isolated view: scripts, forms and remote content removed
                    <span *ngIf="dropped()"> ({{ dropped() }} element{{ dropped() === 1 ? '' : 's' }} dropped)</span>
                </span>
                <span class="text-surface-400" *ngIf="truncated()">Document shortened to {{ maxLength | number }} characters</span>
            </div>
            <iframe *ngIf="srcdoc(); else empty" [srcdoc]="srcdoc()" sandbox="" referrerpolicy="no-referrer" class="w-full border-0 bg-white" [style.height.px]="height" title="Regulation document"></iframe>
            <ng-template #empty>
                <div *ngIf="documentUrl; else nothing" class="py-10 px-6 text-center">
                    <div class="inline-flex items-center justify-center w-16 h-16 rounded-full bg-surface-100 dark:bg-surface-700 mb-4">
                        <i class="pi text-2xl text-green-500" [ngClass]="isPdf() ? 'pi-file-pdf' : 'pi-file'"></i>
                    </div>
                    <div class="text-lg font-semibold text-surface-900 dark:text-surface-0 mb-2">This regulation is published as a document</div>
                    <p class="text-sm text-surface-500 max-w-md mx-auto mb-4">The regulator provides it as a file rather than as web text. Open it to read the regulation.</p>
                    <a [href]="documentUrl" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-contrast font-medium no-underline">
                        <i class="pi pi-external-link"></i>Open document
                    </a>
                    <div class="text-xs text-surface-400 mt-3">View on the regulator's site</div>
                </div>
                <ng-template #nothing>
                    <div class="p-6 text-center text-surface-400 text-sm">No document content stored for this record.</div>
                </ng-template>
            </ng-template>
        </div>
    `
})
export class DocumentViewerComponent implements OnChanges {
    /** Raw stored HTML (document_html) or plain text (content_text). */
    @Input() html: string | null | undefined = null;
    @Input() text: string | null | undefined = null;
    /** Where the regulator publishes the document; shown as a link when no text is stored (a PDF, for instance). */
    @Input() documentUrl: string | null | undefined = null;
    @Input() height = 640;
    @Input() maxLength = 600_000;

    isPdf(): boolean {
        return /\.pdf(\?|#|$)/i.test(this.documentUrl ?? '');
    }

    readonly srcdoc = signal<string>('');
    readonly dropped = signal(0);
    readonly truncated = signal(false);

    ngOnChanges(changes: SimpleChanges): void {
        if (changes['html'] || changes['text'] || changes['maxLength']) {
            this.render();
        }
    }

    private render(): void {
        if (this.html && this.html.trim()) {
            const { body, dropped } = sanitiseHtml(this.html.slice(0, this.maxLength));
            this.truncated.set(this.html.length > this.maxLength);
            this.dropped.set(dropped);
            this.srcdoc.set(wrap(body));
            return;
        }
        if (this.text && this.text.trim()) {
            const t = this.text.slice(0, this.maxLength);
            this.truncated.set(this.text.length > this.maxLength);
            this.dropped.set(0);
            this.srcdoc.set(wrap(`<pre class="plain">${escapeHtml(t)}</pre>`));
            return;
        }
        this.srcdoc.set('');
        this.dropped.set(0);
        this.truncated.set(false);
    }
}

const DROP_ELEMENTS = [
    'script',
    'noscript',
    'iframe',
    'frame',
    'frameset',
    'object',
    'embed',
    'applet',
    'form',
    'input',
    'button',
    'select',
    'textarea',
    'link',
    'meta',
    'base',
    'template',
    'svg',
    'math',
    'audio',
    'video',
    'source',
    'track',
    'canvas',
    'dialog'
];

const URL_ATTRS = ['href', 'src', 'srcset', 'action', 'formaction', 'poster', 'background', 'xlink:href', 'data'];

/** Returns the body markup with everything executable or remote removed, plus a count of what went. */
function sanitiseHtml(raw: string): { body: string; dropped: number } {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    let dropped = 0;
    for (const tag of DROP_ELEMENTS) {
        for (const el of Array.from(doc.querySelectorAll(tag))) {
            el.remove();
            dropped++;
        }
    }
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT);
    const elements: Element[] = [];
    while (walker.nextNode()) elements.push(walker.currentNode as Element);
    for (const el of elements) {
        for (const attr of Array.from(el.attributes)) {
            const name = attr.name.toLowerCase();
            const value = attr.value.trim().toLowerCase();
            if (name.startsWith('on')) {
                el.removeAttribute(attr.name);
                dropped++;
            } else if (URL_ATTRS.includes(name) && (value.startsWith('javascript:') || value.startsWith('vbscript:') || value.startsWith('data:text/html'))) {
                el.removeAttribute(attr.name);
                dropped++;
            } else if (name === 'style' && /expression\s*\(|url\s*\(|@import/i.test(attr.value)) {
                el.removeAttribute(attr.name);
                dropped++;
            }
        }
        if (el.tagName === 'A') {
            el.setAttribute('rel', 'noopener noreferrer nofollow');
            el.setAttribute('target', '_blank');
        }
        if (el.tagName === 'IMG') {
            // the frame's CSP blocks the request anyway; a placeholder reads better than a broken icon
            el.setAttribute('alt', el.getAttribute('alt') || '[image]');
            el.removeAttribute('src');
            el.removeAttribute('srcset');
        }
    }
    return { body: doc.body.innerHTML, dropped };
}

function wrap(body: string): string {
    return (
        `<!doctype html><html><head><meta charset="utf-8">` +
        `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; form-action 'none'; base-uri 'none'">` +
        `<style>body{font:14px/1.6 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1f2937;margin:16px;word-wrap:break-word}` +
        `table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #d1d5db;padding:4px 6px;vertical-align:top}` +
        `pre.plain{white-space:pre-wrap;font:13px/1.5 ui-monospace,Consolas,monospace}img{max-width:100%}a{color:#2563eb}</style>` +
        `</head><body>${body}</body></html>`
    );
}

function escapeHtml(s: string): string {
    return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}
