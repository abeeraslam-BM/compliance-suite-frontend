import { AfterViewChecked, Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TagModule } from 'primeng/tag';
import { AskStateService, QuoteParts, ShownAnswer } from '../../services/ask-state.service';
import { AskSource } from '../../models/library.model';
import { BASE } from '../../utils/display';

/** Ask the library: plain-language questions answered only from published clauses, each answer with the
 *  clauses it relied on (link -> the clause highlighted in its document, with a way back here).
 *  The conversation lives in AskStateService, so it is still there after visiting a document. */
@Component({
    selector: 'app-pc-ask',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, InputTextModule, TagModule],
    templateUrl: './ask.component.html'
})
export class AskComponent implements OnInit, AfterViewChecked {
    readonly state = inject(AskStateService);
    private router = inject(Router);

    @ViewChild('thread') private threadBox?: ElementRef<HTMLElement>;
    private shown = ''; // what the thread showed last: scroll to the bottom when it changes

    question = '';

    ngOnInit(): void {
        this.state.loadHistory();
    }

    newConversation(): void {
        if (!this.asking) this.state.clear();
    }

    get asking(): string | null {
        return this.state.asking;
    }

    get answers(): ShownAnswer[] {
        return this.state.answers;
    }

    /** The conversation in reading order: oldest at the top (the state keeps the newest first). */
    get turns(): ShownAnswer[] {
        return [...this.state.answers].reverse();
    }

    ngAfterViewChecked(): void {
        const now = `${this.state.conversationId}|${this.answers.length}|${this.asking ?? ''}`;
        if (now !== this.shown && this.threadBox) {
            this.shown = now;
            const box = this.threadBox.nativeElement;
            box.scrollTop = box.scrollHeight;
        }
    }

    ask(text?: string): void {
        const question = (text ?? this.question).trim();
        if (!question || this.asking) return;
        this.state.ask(question);
        this.question = '';
    }

    /** Section line under the document name: '§4.4.1 Legal background', or the heading alone. */
    section(s: AskSource): string {
        if (s.number && s.heading && s.heading !== s.number) return s.heading.startsWith(s.number) ? `§${s.heading}` : `§${s.number} ${s.heading}`;
        if (s.number) return `§${s.number}`;
        return s.heading || '';
    }

    toggle(a: ShownAnswer, s: AskSource): void {
        a.expanded.has(s.clause_id) ? a.expanded.delete(s.clause_id) : a.expanded.add(s.clause_id);
    }

    /** Text before the quote; shortened while collapsed so the quote stays in view. */
    lead(a: ShownAnswer, s: AskSource, q: QuoteParts): string {
        if (a.expanded.has(s.clause_id) || q.before.length <= 120) return q.before;
        return '…' + q.before.slice(-100).replace(/^\S*\s/, '');
    }

    open(s: AskSource): void {
        this.router.navigate([BASE, 'library', s.document_id], { queryParams: { clause: s.clause_id, from: 'ask' } });
    }
}
