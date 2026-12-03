import { Component, OnInit, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { RadioButtonModule } from 'primeng/radiobutton';
import { TextareaModule } from 'primeng/textarea';
import { CurrentUserService } from '@/core/services/current-user.service';
import { MenuModule } from 'primeng/menu';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { ArticleDrawerComponent } from '../../components/article-drawer.component';
import { RecheckDialogComponent } from '../../../components/recheck-dialog.component';
import { RegulationCheckApiService } from '../../services/regulation-check-api.service';
import { FeedbackOptions, FindingDetail, LinkedFinding, Place, WhereOption } from '../../models/regulation-check.model';
import { ManualNote } from '../../../models/library.model';
import { DiffPart, kindText, kindTone, priorityTone, wordDiff } from '../../utils/regulation-check-display';

/** Screen 4: one finding — regulation says, policy says now, suggested text, the places to apply it to. */
@Component({
    selector: 'app-pc-regulation-finding',
    standalone: true,
    imports: [CommonModule, FormsModule, ArticleDrawerComponent, RecheckDialogComponent, ButtonModule, CheckboxModule, DialogModule, MenuModule, RadioButtonModule, TagModule, TextareaModule, TooltipModule],
    templateUrl: './finding.component.html'
})
export class RegulationFindingComponent implements OnInit {
    private api = inject(RegulationCheckApiService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private location = inject(Location);
    private currentUser = inject(CurrentUserService);

    readonly kindText = kindText;
    readonly kindTone = kindTone;
    readonly priorityTone = priorityTone;

    finding: FindingDetail | null = null;
    diff: DiffPart[] = [];
    ticked = new Set<string>();
    /** D82: the place chosen in WHERE TO ADD IT, and the previews open. */
    chosen: number | null = null;
    previews = new Set<number>();
    loading = true;
    more = false;

    readonly menu: MenuItem[] = [
        { label: 'Check against other clauses', icon: 'pi pi-search', command: () => (this.rechecking = true) },
        { label: 'I disagree (override)', icon: 'pi pi-times-circle', command: () => this.startOverride(null) }
    ];
    /** A23: the "Check against other clauses" dialog. */
    rechecking = false;

    // D63: decisions are saved as new rows; the agent's finding stays as it was
    options: FeedbackOptions = { picks: [], reason_required: false };
    editing = false;
    editText = '';
    overriding = false;
    pick: string | null = null;
    note = '';
    saving = false;
    error: string | null = null;
    /** D125: the linked finding an edit / override is for; null = this finding. */
    target: LinkedFinding | null = null;
    readonly partTitle = { steps: 'How to achieve it: procedure steps', rule: 'The policy rule above these steps' };

    ngOnInit(): void {
        this.currentUser.load().subscribe();
        this.api.feedbackOptions().subscribe((o) => (this.options = o));
        this.route.paramMap.subscribe((p) => this.load(p.get('id') ?? ''));
    }

    private load(id: string): void {
        this.loading = true;
        this.more = false;
        this.api
            .finding(id)
            .pipe(finalize(() => (this.loading = false)))
            .subscribe((f) => {
                this.finding = f;
                this.diff = f.current_text && f.suggested_text ? wordDiff(f.current_text, f.suggested_text) : [];
                this.ticked = new Set(f.places.filter((p) => p.ticked).map((p) => p.finding_id));
                this.chosen = f.moved?.location_id ?? f.where_options.find((o) => o.this)?.location_id ?? null;
                this.previews = new Set();
            });
    }

    /** A23: after the finding was closed as covered from the re-check. */
    afterRecheck(): void {
        if (this.finding) this.load(this.finding.finding_id);
    }

    get isGap(): boolean {
        return !this.finding?.current_text;
    }

    /** Policy clauses that partly meet the obligation (the evidence the judge quoted). */
    get policyQuotes(): { document?: string; section?: string; quote: string }[] {
        return ((this.finding?.evidence ?? []) as { kind: string; document?: string; section?: string; quote: string }[]).filter((e) => e.kind === 'policy' && !!e.quote);
    }

    /** D72: a clause only removed rules needed — the owner keeps it, removes it or edits it. */
    get retire(): boolean {
        return this.finding?.kind === 'no_longer_required';
    }

    keep(): void {
        this.decide({ kind: 'override', pick: 'keep', note: null });
    }

    get manual(): boolean {
        return this.finding?.suggestion_status === 'manual_needed';
    }

    toggle(place: Place, on: boolean): void {
        on ? this.ticked.add(place.finding_id) : this.ticked.delete(place.finding_id);
    }

    /** Conflicts are fixed at every place (D50, tick boxes); everything else goes to one place (D82, radio). */
    get oneplace(): boolean {
        return this.finding?.kind !== 'conflict';
    }

    /** The place in force: where the owner moved it, else its own. */
    get current(): number | null {
        return this.finding?.moved?.location_id ?? this.finding?.where_options.find((o) => o.this)?.location_id ?? null;
    }

    togglePreview(o: WhereOption): void {
        this.previews.has(o.location_id) ? this.previews.delete(o.location_id) : this.previews.add(o.location_id);
    }

    previewOf(p: Place): WhereOption | undefined {
        return this.finding?.where_options.find((o) => o.finding_id === p.finding_id);
    }

    placeLabel(o: WhereOption | null | undefined): string {
        if (!o) return 'another place';
        return o.new_document ? `a new ${o.new_document.doc_type}: ${o.new_document.title}` : `${o.document}${o.section ? ' · ' + o.section : ''}`;
    }

    /** D82: saves the chosen place; the text stays as drafted for the first place. */
    move(locationId: number | null = this.chosen): void {
        if (!this.finding || locationId === null) return;
        this.saving = true;
        this.error = null;
        this.api
            .place(this.finding.finding_id, { location_id: locationId, by: this.who })
            .pipe(finalize(() => (this.saving = false)))
            .subscribe({
                next: () => this.load(this.finding!.finding_id),
                error: (e) => (this.error = e?.error?.detail ?? 'The place could not be saved.')
            });
    }

    moveBack(): void {
        this.move(this.finding?.where_options.find((o) => o.this)?.location_id ?? null);
    }

    private get who(): string {
        return this.currentUser.profile()?.name ?? 'Unknown user';
    }

    private decide(body: { kind: string; text?: string | null; places?: string[]; pick?: string | null; note?: string | null }, id?: string): void {
        if (!this.finding) return;
        this.saving = true;
        this.error = null;
        this.api
            .decide(id ?? this.finding.finding_id, { ...body, by: this.who })
            .pipe(finalize(() => (this.saving = false)))
            .subscribe({
                next: () => {
                    this.editing = this.overriding = false;
                    this.load(this.finding!.finding_id);
                },
                error: (e) => (this.error = e?.error?.detail ?? 'The decision could not be saved.')
            });
    }

    accept(): void {
        this.decide({ kind: 'accept', places: [...this.ticked] });
    }

    startEdit(g: LinkedFinding | null = null): void {
        this.target = g;
        const src = g ?? this.finding;
        this.editText = src?.decision?.result.text ?? src?.suggested_text ?? src?.current_text ?? '';
        this.editing = true;
    }

    saveEdit(): void {
        this.decide({ kind: 'edit', text: this.editText }, this.target?.finding_id);
    }

    /** D125: accept / undo the procedure steps (or policy rule) on their own. */
    acceptLinked(g: LinkedFinding): void {
        this.decide({ kind: 'accept', places: [g.finding_id] }, g.finding_id);
    }

    /** The owner's own text when they edited it, else the suggestion. */
    linkedText(g: LinkedFinding): string {
        return (g.decision?.kind === 'edit' ? g.decision.result.text : null) ?? g.suggested_text ?? '';
    }

    undoLinked(g: LinkedFinding): void {
        this.decide({ kind: 'undo' }, g.finding_id);
    }

    startOverride(g: LinkedFinding | null = null): void {
        this.target = g;
        this.pick = null;
        this.note = '';
        this.overriding = true;
    }

    get canOverride(): boolean {
        return !this.options.reason_required || !!this.pick || !!this.note.trim();
    }

    saveOverride(): void {
        this.decide({ kind: 'override', pick: this.pick, note: this.note.trim() || null }, this.target?.finding_id);
    }

    openParent(): void {
        if (this.finding?.parent_finding_id) this.router.navigate(['/policy/regulation-checks/finding', this.finding.parent_finding_id]);
    }

    undo(): void {
        this.decide({ kind: 'undo' });
    }

    evidenceLabel(kind: string): string {
        return { regulation: 'Regulation', policy: 'Policy', checked: 'Checked, not found' }[kind] ?? kind;
    }

    back(): void {
        if (this.finding) this.router.navigate(['/policy/regulation-checks', this.finding.check.check_id]);
        else this.location.back();
    }

    /** D106: the upload screen, filled in with the document the policy refers to; it returns here after publishing. */
    uploadManual(n: ManualNote): void {
        if (!n.upload) return;
        this.router.navigate(['/policy/upload'], {
            queryParams: { title: n.upload.title, type: n.upload.doc_type, by: n.referred_by, back: this.router.url }
        });
    }

    verdictText(v: string): string {
        return { covered: 'covered', partial: 'partly covered', gap: 'still a gap', conflict: 'it conflicts', out_of_scope: 'out of scope' }[v] ?? v;
    }
}
