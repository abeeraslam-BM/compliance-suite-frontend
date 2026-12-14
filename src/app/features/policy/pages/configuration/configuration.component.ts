import { AuthService } from '@/core/services/auth.service';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { finalize } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TabsModule } from 'primeng/tabs';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { CurrentUserService } from '@/core/services/current-user.service';
import { ScoringSettingsComponent } from '../../regulation-checks/pages/scoring-settings/scoring-settings.component';

interface DocType {
    name: string;
    also: string[];
    proof: 'full' | 'supporting' | 'none';
    answers: string[];
    receives_fixes: boolean;
    switch?: string | null;
}

interface Documents {
    guidelines_count_as_proof: boolean;
    minutes_in_checks: boolean;
    types: DocType[];
}

interface ReportSettings {
    title: string;
    footer: string;
    findings: 'all' | 'p1_p2' | 'accepted';
    include_quotes: boolean;
    include_covered: boolean;
    sections: Record<string, boolean>;
}

interface TemplateVersion {
    version: number;
    file_name: string;
    uploaded_by: string;
    uploaded_at: string;
    active: boolean;
}

interface TemplateInfo {
    fields: Record<string, string>;
    versions: TemplateVersion[];
}

interface Values {
    models: Record<string, string | null>;
    organisation: { name_in_documents: string; organisation_type: string; country: string; roles_held: string[] };
    reviews: { reason_required: boolean };
    alerts: { alert_after_minutes: number; wait_max_hours: number };
    documents?: Documents;
    report?: ReportSettings;
    uc2?: { watch_hours: number };
}

interface Tested {
    size?: string;
    licence?: string;
    role?: string;
    results?: Record<string, string>;
}

interface Settings {
    values: Values;
    defaults: Values;
    steps: { step: string; label: string; optional: boolean }[];
    models: { value: string; label: string; local: boolean; tested?: Tested }[];
    version: number | null;
    changed_by: string | null;
    changed_at: string | null;
}

interface Saved {
    version: number;
    changed_by: string;
    changed_at: string;
    note: string | null;
}

/** Everything a user may change, in one place. Severity and priority save on their own, with their own history. */
@Component({
    selector: 'app-pc-configuration',
    standalone: true,
    imports: [CommonModule, FormsModule, ButtonModule, InputNumberModule, InputTextModule, MessageModule, MultiSelectModule, SelectModule, TableModule, TabsModule, TextareaModule, ToggleSwitchModule, ScoringSettingsComponent],
    templateUrl: './configuration.component.html'
})
export class ConfigurationComponent implements OnInit {
    private http = inject(HttpClient);
    private user = inject(CurrentUserService);
    private readonly url = '/policyapi/settings';
    /** GET and PUT /settings are the administrator's (SUITE.SETTINGS:EDIT). Without it the settings tabs say so instead of
     *  asking and being refused; Severity and priority (scoring, UC108.SCORING:VIEW) and the report template stay. */
    readonly canEditSettings = inject(AuthService).hasPermission(PERMISSIONS.settingsEdit);
    readonly canEditTemplate = inject(AuthService).hasPermission(PERMISSIONS.uc108TemplateEdit);

    // without the administrator's settings permission the page opens on the first tab the officer may read
    tab = this.canEditSettings ? 'models' : 'severity';
    settings: Settings | null = null;
    values: Values | null = null;
    roles = '';
    also: string[] = []; // other names per type, comma-separated while editing

    readonly proofOptions = [
        { value: 'full', label: 'Full: can show an obligation is met' },
        { value: 'supporting', label: 'Supporting: partial at most' },
        { value: 'none', label: 'Not used in checks' }
    ];
    readonly answerOptions = [
        { value: 'rules', label: 'Rules (what must be done)' },
        { value: 'steps', label: 'Steps (how it is done)' },
        { value: 'governance', label: 'Governance (committees, who decides)' }
    ];
    readonly switchLabels: Record<string, string> = {
        guidelines_count_as_proof: 'Used only while "Guidelines and training count as proof" is on',
        minutes_in_checks: 'Used only while "Meeting minutes in checks" is on'
    };
    readonly reportFindingOptions = [
        { value: 'all', label: 'All findings' },
        { value: 'p1_p2', label: 'P1 and P2 only' },
        { value: 'accepted', label: 'Accepted fixes only' }
    ];
    readonly reportSections = [
        { key: 'summary', label: 'Summary', help: 'Counts of covered, partly covered and not covered obligations, and the review progress.' },
        { key: 'findings', label: 'What needs action', help: 'Each finding: the obligation, what the policy says, the suggested fix and the decision.' },
        { key: 'accepted_fixes', label: 'Accepted fixes', help: 'The changes to make in the next version.' },
        { key: 'appendix', label: 'Appendix', help: 'Policies checked and the models used.' }
    ];
    readonly placeholderHelp = 'Example: {{ check.title }}. A list repeats between {%p for f in findings %} and {%p endfor %}; a table row with {%tr for x in accepted_fixes %} … {%tr endfor %}.';
    templateInfo: TemplateInfo | null = null;
    templateBusy = false;
    templateError: string | null = null;
    templateSaved: string | null = null;
    note = '';
    history: Saved[] = [];
    loading = true;
    saving = false;
    error: string | null = null;
    saved: string | null = null;

    ngOnInit(): void {
        this.user.load().subscribe();
        this.load();
    }

    private load(): void {
        if (!this.canEditSettings) {
            this.loading = false;
            this.loadTemplates();
            return;
        }
        this.http
            .get<Settings>(this.url)
            .pipe(finalize(() => (this.loading = false)))
            .subscribe({
                next: (s) => this.show(s),
                error: () => (this.error = 'The settings could not be loaded.')
            });
        this.http.get<Saved[]>(`${this.url}/history`).subscribe((h) => (this.history = h));
        this.loadTemplates();
    }

    private loadTemplates(): void {
        this.http.get<TemplateInfo>('/policyapi/report-template/info').subscribe({ next: (t) => (this.templateInfo = t), error: () => (this.templateInfo = null) });
    }

    get templateVersions(): TemplateVersion[] {
        return this.templateInfo?.versions ?? [];
    }

    get activeTemplate(): TemplateVersion | null {
        return this.templateVersions.find((v) => v.active) ?? null;
    }

    get fieldList(): { name: string; about: string }[] {
        return Object.entries(this.templateInfo?.fields ?? {}).map(([name, about]) => ({ name, about }));
    }

    private by(): string {
        return this.user.profile()?.name ?? 'Unknown user';
    }

    downloadTemplate(version?: number): void {
        const params: Record<string, string> = version === undefined ? {} : { version: String(version) };
        this.http.get('/policyapi/report-template', { params, observe: 'response', responseType: 'blob' }).subscribe((r) => {
            const header = r.headers.get('Content-Disposition') ?? '';
            const url = URL.createObjectURL(r.body as Blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = decodeURIComponent(header.split("filename*=UTF-8''")[1] ?? 'report_template.docx');
            a.click();
            URL.revokeObjectURL(url);
        });
    }

    uploadTemplate(picker: HTMLInputElement): void {
        const file = picker.files?.[0];
        picker.value = '';
        if (!file) return;
        const form = new FormData();
        form.append('file', file);
        form.append('by', this.by());
        this.templateBusy = true;
        this.templateError = this.templateSaved = null;
        this.http
            .post<{ version: number }>('/policyapi/report-template', form)
            .pipe(finalize(() => (this.templateBusy = false)))
            .subscribe({
                next: (r) => {
                    this.templateSaved = `Template version ${r.version} is now in use.`;
                    this.loadTemplates();
                },
                error: (e) => (this.templateError = e?.error?.detail ?? 'The template could not be saved.')
            });
    }

    useTemplate(version: number): void {
        this.templateError = this.templateSaved = null;
        this.http.post('/policyapi/report-template/use', { version, by: this.by() }).subscribe({
            next: () => {
                this.templateSaved = version ? `Template version ${version} is now in use.` : 'The default template is now in use.';
                this.loadTemplates();
            },
            error: (e) => (this.templateError = e?.error?.detail ?? 'Could not change the template.')
        });
    }

    private show(s: Settings): void {
        this.settings = s;
        this.values = JSON.parse(JSON.stringify(s.values));
        this.roles = s.values.organisation.roles_held.join('\n');
        this.also = (s.values.documents?.types ?? []).map((t) => (t.also ?? []).join(', '));
        this.note = '';
    }

    addType(): void {
        this.values?.documents?.types.push({ name: '', also: [], proof: 'full', answers: ['rules'], receives_fixes: true, switch: null });
        this.also.push('');
    }

    removeType(i: number): void {
        this.values?.documents?.types.splice(i, 1);
        this.also.splice(i, 1);
    }

    get modelOptions() {
        return (this.settings?.models ?? []).map((m) => ({ value: m.value, label: m.local ? `${m.label} (your own server)` : m.label }));
    }

    private current(): Values {
        const v = this.values!;
        const out: Values = {
            ...v,
            organisation: {
                ...v.organisation,
                roles_held: this.roles
                    .split('\n')
                    .map((r) => r.trim())
                    .filter((r) => r)
            }
        };
        if (v.documents) {
            out.documents = {
                ...v.documents,
                types: v.documents.types.map((t, i) => ({
                    ...t,
                    name: t.name.trim(),
                    also: (this.also[i] ?? '')
                        .split(',')
                        .map((a) => a.trim())
                        .filter((a) => a)
                }))
            };
        }
        return out;
    }

    get changed(): boolean {
        return !!this.values && !!this.settings && JSON.stringify(this.current()) !== JSON.stringify(this.settings.values);
    }

    reset(): void {
        if (this.settings) this.show(this.settings);
        this.error = this.saved = null;
    }

    save(): void {
        if (!this.values || !this.changed) return;
        this.saving = true;
        this.error = this.saved = null;
        const by = this.user.profile()?.name ?? 'Unknown user';
        this.http
            .put<Settings>(this.url, { values: this.current(), by, note: this.note.trim() || null })
            .pipe(finalize(() => (this.saving = false)))
            .subscribe({
                next: (s) => {
                    this.show(s);
                    this.saved = 'Saved. Checks started from now on use these settings.';
                    this.http.get<Saved[]>(`${this.url}/history`).subscribe((h) => (this.history = h));
                },
                error: (e) => (this.error = e?.error?.detail ?? 'The settings could not be saved.')
            });
    }
}
