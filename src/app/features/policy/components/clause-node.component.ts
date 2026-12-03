import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { TooltipModule } from 'primeng/tooltip';
import { CellStyle, Clause, ClauseContent, ClauseUpdate } from '../models/library.model';

export type ClauseActionKind = 'accept' | 'unaccept' | 'drop' | 'restore' | 'edit' | 'cancel' | 'save' | 'split' | 'unsplit' | 'locate' | 'toggle';

export interface ClauseAction {
    kind: ClauseActionKind;
    clause: Clause;
    change?: ClauseUpdate;
}

type TablePiece = Extract<ClauseContent, { type: 'table' }>;

interface TableCell {
    html: string;
    head: boolean;
    bg: string | null;
    color: string | null;
    rowspan: number | null;
    colspan: number | null;
}

/** Rows ready to draw, with colours and merged cells; a cell covered by a merged one is left out. */
function tableCells(piece: TablePiece): TableCell[][] {
    const covered = new Set<string>();
    const row = (cells: string[], styles: CellStyle[], r: number, head: boolean): TableCell[] =>
        cells.flatMap((html, c) => {
            if (covered.has(`${r}:${c}`)) return [];
            const s = styles[c] ?? {};
            const rowspan = s.rowspan ?? 1;
            const colspan = s.colspan ?? 1;
            for (let dr = 0; dr < rowspan; dr++) {
                for (let dc = 0; dc < colspan; dc++) {
                    if (dr || dc) covered.add(`${r + dr}:${c + dc}`);
                }
            }
            return [{ html, head, bg: s.bg ?? null, color: s.color ?? null, rowspan: rowspan > 1 ? rowspan : null, colspan: colspan > 1 ? colspan : null }];
        });
    const header = piece.header_html ? [row(piece.header_html, piece.header_styles ?? [], -1, true)] : [];
    return [...header, ...piece.rows_html.map((cells, r) => row(cells, piece.styles?.[r] ?? [], r, false))];
}

/** One clause and its sub-clauses. Only displays; every action goes up to the page. */
@Component({
    selector: 'app-pc-clause-node',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, InputTextModule, TagModule, TextareaModule, TooltipModule, ClauseNodeComponent],
    templateUrl: './clause-node.component.html'
})
export class ClauseNodeComponent implements OnChanges {
    @Input({ required: true }) clause!: Clause;
    @Input() editable = false;
    @Input() editingId: number | null = null;
    @Input() busyId: number | null = null;
    @Input() locatedId: number | null = null;
    @Input() collapsed = new Set<number>();
    @Input() pages: Record<string, number> = {};
    @Output() action = new EventEmitter<ClauseAction>();

    private tables = new WeakMap<TablePiece, TableCell[][]>();

    headingText = '';
    paragraphTexts: Record<number, string> = {};

    get editing(): boolean {
        return this.editingId === this.clause.clause_id;
    }

    get busy(): boolean {
        return this.busyId === this.clause.clause_id;
    }

    get dropped(): boolean {
        return this.clause.review_status === 'dropped';
    }

    get page(): number | undefined {
        return this.pages[this.clause.clause_id];
    }

    get isCollapsed(): boolean {
        return this.collapsed.has(this.clause.clause_id);
    }

    get canSplit(): boolean {
        const c = this.clause.content;
        return !this.clause.children.length && (c.length >= 2 || (c.length === 1 && c[0].type === 'paragraph'));
    }

    get canEdit(): boolean {
        return !!this.clause.heading || this.clause.content.some((p) => p.type === 'paragraph');
    }

    ngOnChanges(changes: SimpleChanges): void {
        if ((changes['editingId'] || changes['clause']) && this.editing) {
            this.headingText = this.clause.heading ?? '';
            this.paragraphTexts = {};
            this.clause.content.forEach((p, i) => {
                if (p.type === 'paragraph') this.paragraphTexts[i] = p.text;
            });
        }
    }

    tableRows(piece: TablePiece): TableCell[][] {
        let rows = this.tables.get(piece);
        if (!rows) {
            rows = tableCells(piece);
            this.tables.set(piece, rows);
        }
        return rows;
    }

    emit(kind: ClauseActionKind): void {
        this.action.emit({ kind, clause: this.clause });
    }

    save(): void {
        const change: ClauseUpdate = {};
        const heading = this.headingText.trim();
        if (this.clause.heading && heading && heading !== this.clause.heading) change.heading = heading;
        const paragraphs: Record<number, string> = {};
        this.clause.content.forEach((p, i) => {
            const text = this.paragraphTexts[i]?.trim();
            if (p.type === 'paragraph' && text && text !== p.text) paragraphs[i] = text;
        });
        if (Object.keys(paragraphs).length) change.paragraphs = paragraphs;
        this.action.emit({ kind: 'save', clause: this.clause, change });
    }
}
