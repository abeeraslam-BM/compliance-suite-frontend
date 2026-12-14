import { Component, OnChanges, inject, input } from '@angular/core';
import { AuthService } from '@/core/services/auth.service';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { MessageModule } from 'primeng/message';

interface Flag {
    where: string;
    sentence: string;
    score: number;
}

interface AuditPage {
    total: number;
    items: { detail: Flag | null }[];
}

/** 1.31: passages of the regulation or the policies that read like instructions to an AI. Shown so a person can look;
 *  every model call treats them as ordinary text, so they can't change a result. */
@Component({
    selector: 'app-instruction-flags',
    standalone: true,
    imports: [CommonModule, MessageModule],
    template: `
        @if (flags.length) {
            <p-message severity="warn" styleClass="w-full" icon="pi pi-shield">
                <div>
                    <div class="font-medium">{{ total }} passage{{ total === 1 ? '' : 's' }} read like instructions to an AI.</div>
                    <div class="text-sm">They were treated as ordinary text and didn't change any result. Check they belong where they are:</div>
                    <ul class="text-sm list-disc ml-5 mt-1">
                        @for (f of flags.slice(0, open ? 50 : 3); track $index) {
                            <li>
                                <span class="text-surface-500">{{ f.where }}:</span> "{{ f.sentence }}"
                            </li>
                        }
                    </ul>
                    @if (flags.length > 3) {
                        <button type="button" class="text-sm underline mt-1" (click)="open = !open">{{ open ? 'Show fewer' : 'Show all ' + flags.length }}</button>
                    }
                </div>
            </p-message>
        }
    `
})
export class InstructionFlagsComponent implements OnChanges {
    private http = inject(HttpClient);
    /** The check's audit trail is UC108.AUDIT:VIEW; without it the flags stay hidden instead of being refused. */
    private readonly canSee = inject(AuthService).hasPermission(PERMISSIONS.uc108AuditView);
    readonly checkId = input.required<string>();
    flags: Flag[] = [];
    total = 0;
    open = false;

    ngOnChanges(): void {
        if (!this.canSee) return;
        this.http.get<AuditPage>(`/policyapi/checks/${this.checkId()}/audit`, { params: { event: 'security.instruction_like', size: 50 } }).subscribe({
            next: (p) => {
                this.total = p.total;
                this.flags = p.items.map((i) => i.detail).filter((d): d is Flag => !!d && !!d.sentence);
            },
            error: () => (this.flags = [])
        });
    }
}
