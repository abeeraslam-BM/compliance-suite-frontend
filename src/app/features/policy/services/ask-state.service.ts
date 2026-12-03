import { Injectable, inject } from '@angular/core';
import { finalize } from 'rxjs';
import { ComplianceApiService } from './compliance-api.service';
import { AskConversation, AskResult } from '../models/library.model';

/** Answer text split into paragraphs and bullet lists ("- " lines), rendered as text (no HTML). */
export type AnswerBlock = { kind: 'p'; text: string } | { kind: 'ul'; items: string[] };

/** A clause's text cut around the words the answer quotes. */
export interface QuoteParts {
    before: string;
    quote: string;
    after: string;
}

export interface ShownAnswer extends AskResult {
    blocks: AnswerBlock[];
    /** By clause id; a source whose quote can't be placed has none and shows plain. */
    quotes: Map<number, QuoteParts>;
    /** Sources whose full clause text is shown. */
    expanded: Set<number>;
}

/**
 * Ask the library conversation, kept for the whole session (not the page): answers and a question still
 * being answered survive moving to a document and back. A browser refresh starts empty.
 */
@Injectable({ providedIn: 'root' })
export class AskStateService {
    private api = inject(ComplianceApiService);

    answers: ShownAnswer[] = [];
    /** Question waiting for its answer. */
    asking: string | null = null;
    /** Sent with each question so follow-ups keep their context. */
    conversationId?: string;

    /** 1.40: recent conversations, to open one again. */
    history: AskConversation[] = [];
    opening: string | null = null;

    loadHistory(): void {
        this.api.askConversations().subscribe({ next: (h) => (this.history = h), error: () => (this.history = []) });
    }

    /** A past conversation shown again (newest answer first); a new question continues it. */
    open(id: string): void {
        if (this.asking || this.opening) return;
        this.opening = id;
        this.api
            .askConversation(id)
            .pipe(finalize(() => (this.opening = null)))
            .subscribe((c) => {
                this.conversationId = c.conversation_id;
                this.answers = c.turns.map((t) => ({ ...t, blocks: toBlocks(t.answer), quotes: toQuotes(t), expanded: new Set<number>() })).reverse();
            });
    }

    ask(question: string): void {
        question = question.trim();
        if (!question || this.asking) return;
        this.asking = question;
        this.api
            .ask(question, this.conversationId)
            .pipe(finalize(() => (this.asking = null)))
            .subscribe((result) => {
                if (result.repeated) {
                    // asked before, same clauses: the earlier conversation opens
                    this.asking = null;
                    this.open(result.conversation_id);
                    this.loadHistory();
                    return;
                }
                this.conversationId = result.conversation_id;
                this.answers = [{ ...result, blocks: toBlocks(result.answer), quotes: toQuotes(result), expanded: new Set() }, ...this.answers];
                this.loadHistory();
            });
    }

    clear(): void {
        this.answers = [];
        this.conversationId = undefined;
    }
}

function toQuotes(result: AskResult): Map<number, QuoteParts> {
    const found = new Map<number, QuoteParts>();
    for (const s of result.sources) {
        const at = s.quote_in_text ? s.text.indexOf(s.quote_in_text) : -1;
        if (at < 0) continue;
        const end = at + s.quote_in_text!.length;
        found.set(s.clause_id, { before: s.text.slice(0, at), quote: s.quote_in_text!, after: s.text.slice(end) });
    }
    return found;
}

/** Lines starting with '-', '•' or '*' become list items; other lines are paragraphs. */
function toBlocks(answer: string): AnswerBlock[] {
    const blocks: AnswerBlock[] = [];
    for (const raw of answer.replace(/\*\*/g, '').split('\n')) {
        const line = raw.trim();
        if (!line) continue;
        const item = line.match(/^[-•*]\s+(.*)$/);
        if (item) {
            const last = blocks[blocks.length - 1];
            if (last?.kind === 'ul') last.items.push(item[1]);
            else blocks.push({ kind: 'ul', items: [item[1]] });
        } else {
            blocks.push({ kind: 'p', text: line });
        }
    }
    return blocks;
}
