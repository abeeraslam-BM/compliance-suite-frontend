import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { ProgressBarModule } from 'primeng/progressbar';
import { TagModule } from 'primeng/tag';
import { ComplianceApiService } from '../../services/compliance-api.service';
import { RegulationCheckApiService } from '../../regulation-checks/services/regulation-check-api.service';
import { PolicyCheckApiService } from '../../policy-checks/services/policy-check-api.service';
import { DocOverview, MissingDocument } from '../../models/library.model';
import { BASE, daysUntil } from '../../utils/display';
import { NextStep, STAGES, StageKey, nextStep, stageIndex, stageLabel, stageOf, stageTone } from '../../utils/stage';

interface Running {
    check_id: string;
    kind: 'regulation' | 'policy';
    title: string;
    status: string;
    step: number | null;
    steps: number;
    done: number | null;
    total: number | null;
}

/** D108: the start page. Where every document stands, what to do next, what is running, what is due. */
@Component({
    selector: 'app-pc-home',
    standalone: true,
    imports: [CommonModule, RouterLink, ButtonModule, ProgressBarModule, TagModule],
    templateUrl: './home.component.html'
})
export class HomeComponent implements OnInit {
    private api = inject(ComplianceApiService);
    private regulationApi = inject(RegulationCheckApiService);
    private policyApi = inject(PolicyCheckApiService);
    private router = inject(Router);

    readonly base = BASE;
    readonly stages = STAGES;
    readonly stageLabel = stageLabel;
    readonly stageTone = stageTone;

    docs: DocOverview[] = [];
    running: Running[] = [];
    missing: MissingDocument[] = [];
    loading = true;
    failed = false;

    ngOnInit(): void {
        forkJoin({
            docs: this.api.overview(),
            regulation: this.regulationApi.checks().pipe(catchError(() => of([]))),
            policy: this.policyApi.checks().pipe(catchError(() => of([]))),
            missing: this.api.libraryMissing().pipe(catchError(() => of({ enabled: false, documents: [] })))
        }).subscribe({
            next: ({ docs, regulation, policy, missing }) => {
                this.docs = docs;
                const live = (s: string) => s === 'queued' || s === 'running';
                this.running = [
                    ...regulation
                        .filter((c) => live(c.status))
                        .map((c) => ({ check_id: c.check_id, kind: 'regulation' as const, title: c.title, status: c.status, step: c.step, steps: c.steps?.length ?? 8, done: c.progress?.done ?? null, total: c.progress?.total ?? null })),
                    ...policy.filter((c) => live(c.status)).map((c) => ({ check_id: c.check_id, kind: 'policy' as const, title: c.policy, status: c.status, step: c.step, steps: 8, done: c.progress?.done ?? null, total: c.progress?.total ?? null }))
                ];
                this.missing = missing.documents;
                this.loading = false;
            },
            error: () => {
                this.failed = true;
                this.loading = false;
            }
        });
    }

    /** How many documents sit in each stage; 'done' is not one of the five. */
    count(key: StageKey): number {
        return this.docs.filter((d) => stageOf(d) === key).length;
    }

    get upToDate(): number {
        return this.count('done');
    }

    get openFindings(): { open: number; p1: number } {
        return this.docs.reduce((n, d) => ({ open: n.open + d.open, p1: n.p1 + d.open_p1 }), { open: 0, p1: 0 });
    }

    /** Documents with something to do: P1 reviews first, then the earliest stage. */
    get todo(): { doc: DocOverview; stage: StageKey; next: NextStep }[] {
        return this.docs
            .map((doc) => ({ doc, stage: stageOf(doc), next: nextStep(doc) }))
            .filter((x) => x.stage !== 'done')
            .sort((a, b) => b.doc.open_p1 - a.doc.open_p1 || stageIndex(b.stage) - stageIndex(a.stage) || b.doc.open - a.doc.open)
            .slice(0, 8);
    }

    get dueReviews(): { doc: DocOverview; days: number }[] {
        return this.docs
            .filter((d) => d.status === 'published')
            .map((doc) => ({ doc, days: daysUntil(doc.review_date) }))
            .filter((x): x is { doc: DocOverview; days: number } => x.days !== null && x.days <= 90)
            .sort((a, b) => a.days - b.days)
            .slice(0, 5);
    }

    progress(r: Running): number {
        if (r.total && r.done !== null) return Math.round((100 * r.done) / r.total);
        return r.step ? Math.round((100 * (r.step - 1)) / r.steps) : 0;
    }

    go(next: NextStep): void {
        this.router.navigate(next.link, { queryParams: next.query });
    }

    library(stage: StageKey): void {
        this.router.navigate([BASE, 'library'], { queryParams: { stage } });
    }

    openCheck(r: Running): void {
        this.router.navigate([BASE, r.kind === 'policy' ? 'policy-checks' : 'regulation-checks', r.check_id]);
    }

    uploadMissing(m: MissingDocument): void {
        this.router.navigate([BASE, 'upload'], { queryParams: { title: m.upload.title, type: m.upload.doc_type, by: m.referred_by[0] ?? null, back: this.router.url } });
    }

    upload(): void {
        this.router.navigate([BASE, 'upload']);
    }

    newRegulationCheck(): void {
        this.router.navigate([BASE, 'regulation-checks', 'new']);
    }
}
