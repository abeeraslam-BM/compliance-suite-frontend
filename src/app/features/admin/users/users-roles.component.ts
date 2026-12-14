import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { MultiSelectModule } from 'primeng/multiselect';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TabsModule } from 'primeng/tabs';
import { TooltipModule } from 'primeng/tooltip';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { StatCardComponent } from '@/shared/components/stat-card/stat-card.component';
import { AuthService } from '@/core/services/auth.service';
import { PERMISSIONS } from '@/core/models/app-user.model';
import { apiErrorText } from '@/features/regulatory-library/utils/display';
import { AdminRole, AdminUser, IdentityAdminService, NewUserBody, UserPatchBody } from '../services/identity-admin.service';

/** The text fields the Edit dialog can change, in the API's own names. */
type EditKey = 'name' | 'email' | 'department' | 'designation';
const EDIT_KEYS: EditKey[] = ['name', 'email', 'department', 'designation'];
type EditSnapshot = Record<EditKey, string> & { active: boolean };

/** Permission codes of one role, grouped by the part before the first dot (SUITE, UC2, UC15, UC108). */
interface PermissionGroup {
    prefix: string;
    codes: string[];
}

const IDENTITY_DOWN = 'The identity service did not answer.';

function groupPermissions(codes: string[]): PermissionGroup[] {
    const byPrefix = new Map<string, string[]>();
    for (const code of codes) {
        const dot = code.indexOf('.');
        const prefix = dot > 0 ? code.slice(0, dot) : code;
        const list = byPrefix.get(prefix) ?? [];
        list.push(code);
        byPrefix.set(prefix, list);
    }
    return [...byPrefix.entries()].map(([prefix, list]) => ({ prefix, codes: [...list].sort() }));
}

/**
 * Users and Roles: the accounts of the compliance suite (GET /auth/admin/users) with dialogs
 * for a new account (POST), the profile fields and active flag (PATCH, changed fields only,
 * plus unlock), the role list (PUT .../roles) and a new password (POST .../password), and the
 * read-only role bundles (GET /auth/admin/roles) with their permission codes. Every function is
 * on the page; the identity service decides what the signed-in administrator may do and says
 * why in plain words, which each dialog shows inline.
 */
@Component({
    selector: 'app-users-roles',
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule, ButtonModule, TableModule, TagModule, DialogModule, InputTextModule, IconFieldModule, InputIconModule, MultiSelectModule, ToggleSwitchModule, TabsModule, TooltipModule, ConfirmDialogModule, StatCardComponent],
    providers: [ConfirmationService],
    templateUrl: './users-roles.component.html'
})
export class UsersRolesComponent implements OnInit {
    private api = inject(IdentityAdminService);
    private auth = inject(AuthService);
    private toast = inject(MessageService);
    private confirm = inject(ConfirmationService);

    /** One sentence from the identity service's own rule (identity/app/passwords.py: length only). */
    readonly passwordRule = 'The identity service accepts any password of 12 to 128 characters and applies no other rule.';

    // ── lists ───────────────────────────────────────────────────────────
    readonly users = signal<AdminUser[]>([]);
    readonly loadingUsers = signal(false);
    readonly usersError = signal<string | null>(null);
    readonly roles = signal<AdminRole[]>([]);
    readonly loadingRoles = signal(false);
    readonly rolesError = signal<string | null>(null);

    readonly searchCtrl = new FormControl('', { nonNullable: true });
    private readonly search = toSignal(this.searchCtrl.valueChanges, { initialValue: '' });

    readonly filteredUsers = computed<AdminUser[]>(() => {
        const q = this.search().trim().toLowerCase();
        const all = this.users();
        if (!q) return all;
        return all.filter((u) => [u.userId, u.name, u.email ?? '', u.department ?? ''].some((v) => v.toLowerCase().includes(q)));
    });
    readonly activeCount = computed(() => this.users().filter((u) => u.active).length);
    readonly lockedCount = computed(() => this.users().filter((u) => u.locked).length);
    readonly signedInUserId = computed(() => this.auth.session()?.userId ?? null);
    /** The identity service asks for SUITE.USERS:EDIT on every write (POST/PATCH/PUT under /auth/admin/users); the buttons follow it. */
    readonly canEdit = this.auth.hasPermission(PERMISSIONS.usersEdit);

    private readonly roleTitles = computed(() => new Map(this.roles().map((r) => [r.key, r.title])));
    private readonly roleGroups = computed(() => new Map(this.roles().map((r) => [r.key, groupPermissions(r.permissions)])));

    // ── dialogs ─────────────────────────────────────────────────────────
    /** The user the Edit, Roles and Password dialogs act on. */
    readonly target = signal<AdminUser | null>(null);
    readonly newOpen = signal(false);
    readonly editOpen = signal(false);
    readonly rolesOpen = signal(false);
    readonly passwordOpen = signal(false);
    readonly saving = signal(false);
    readonly unlocking = signal(false);
    /** The service's `detail` for the open dialog, shown under its form. */
    readonly dialogError = signal<string | null>(null);
    /** The user id whose activate / deactivate call is running, so only that row's button spins. */
    readonly togglingActive = signal<string | null>(null);

    readonly newForm = new FormGroup({
        userId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
        name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
        email: new FormControl('', { nonNullable: true }),
        department: new FormControl('', { nonNullable: true }),
        designation: new FormControl('', { nonNullable: true }),
        password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
        confirm: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
        roles: new FormControl<string[]>([], { nonNullable: true })
    });

    readonly editForm = new FormGroup({
        name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
        email: new FormControl('', { nonNullable: true }),
        department: new FormControl('', { nonNullable: true }),
        designation: new FormControl('', { nonNullable: true }),
        active: new FormControl(true, { nonNullable: true })
    });
    /** The account's values when the Edit dialog opened, to send only what changed. */
    private editSnapshot: EditSnapshot | null = null;

    readonly rolesForm = new FormGroup({
        roles: new FormControl<string[]>([], { nonNullable: true })
    });

    readonly passwordForm = new FormGroup({
        password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
        confirm: new FormControl('', { nonNullable: true, validators: [Validators.required] })
    });

    ngOnInit(): void {
        this.refresh();
    }

    // ── loading ─────────────────────────────────────────────────────────

    refresh(): void {
        this.loadUsers();
        this.loadRoles();
    }

    loadUsers(): void {
        this.loadingUsers.set(true);
        this.usersError.set(null);
        this.api.users().subscribe({
            next: (list) => {
                this.users.set(list);
                this.loadingUsers.set(false);
            },
            error: (err) => {
                this.usersError.set(apiErrorText(err, IDENTITY_DOWN));
                this.loadingUsers.set(false);
            }
        });
    }

    loadRoles(): void {
        this.loadingRoles.set(true);
        this.rolesError.set(null);
        this.api.roles().subscribe({
            next: (list) => {
                this.roles.set(list);
                this.loadingRoles.set(false);
            },
            error: (err) => {
                this.rolesError.set(apiErrorText(err, IDENTITY_DOWN));
                this.loadingRoles.set(false);
            }
        });
    }

    // ── display helpers ─────────────────────────────────────────────────

    /** The role's title when the roles list knows it, else the key itself. */
    roleTitle(key: string): string {
        return this.roleTitles().get(key) ?? key;
    }

    permissionGroups(role: AdminRole): PermissionGroup[] {
        return this.roleGroups().get(role.key) ?? groupPermissions(role.permissions);
    }

    isMe(u: AdminUser): boolean {
        return u.userId === this.signedInUserId();
    }

    // ── new user ────────────────────────────────────────────────────────

    openNew(): void {
        this.newForm.reset({ userId: '', name: '', email: '', department: '', designation: '', password: '', confirm: '', roles: [] });
        this.dialogError.set(null);
        this.newOpen.set(true);
    }

    /** POST /auth/admin/users with the trimmed fields; empty optional fields are left out. */
    saveNew(): void {
        if (this.saving()) return;
        const v = this.newForm.getRawValue();
        if (this.newForm.invalid) {
            this.newForm.markAllAsTouched();
            this.dialogError.set('Login ID, name and password are required.');
            return;
        }
        if (v.password !== v.confirm) {
            this.dialogError.set('The two passwords do not match.');
            return;
        }
        const body: NewUserBody = { userId: v.userId.trim(), name: v.name.trim(), password: v.password, roles: v.roles };
        if (v.email.trim()) body.email = v.email.trim();
        if (v.department.trim()) body.department = v.department.trim();
        if (v.designation.trim()) body.designation = v.designation.trim();
        this.saving.set(true);
        this.dialogError.set(null);
        this.api.createUser(body).subscribe({
            next: (u) => {
                this.saving.set(false);
                this.newOpen.set(false);
                this.toast.add({ severity: 'success', summary: 'User created', detail: `User ${u.userId} created` });
                this.loadUsers();
            },
            error: (err) => {
                this.saving.set(false);
                this.dialogError.set(apiErrorText(err, IDENTITY_DOWN));
            }
        });
    }

    // ── edit user ───────────────────────────────────────────────────────

    openEdit(u: AdminUser): void {
        this.target.set(u);
        this.editForm.reset({ name: u.name, email: u.email ?? '', department: u.department ?? '', designation: u.designation ?? '', active: u.active });
        this.editSnapshot = this.snapshotFromEditForm();
        this.dialogError.set(null);
        this.editOpen.set(true);
    }

    private snapshotFromEditForm(): EditSnapshot {
        const v = this.editForm.getRawValue();
        return { name: v.name.trim(), email: v.email.trim(), department: v.department.trim(), designation: v.designation.trim(), active: v.active };
    }

    /** Only the fields that differ from the account as it was when the dialog opened. */
    private changedFields(): UserPatchBody {
        const before = this.editSnapshot;
        const now = this.snapshotFromEditForm();
        const body: UserPatchBody = {};
        for (const key of EDIT_KEYS) {
            if (!before || before[key] !== now[key]) body[key] = now[key];
        }
        if (!before || before.active !== now.active) body.active = now.active;
        return body;
    }

    /** PATCH /auth/admin/users/{userId} with the changed fields only. */
    saveEdit(): void {
        const u = this.target();
        if (!u || this.saving()) return;
        const body = this.changedFields();
        if (body.name !== undefined && !body.name) {
            this.dialogError.set('The name cannot be empty.');
            return;
        }
        if (!Object.keys(body).length) {
            this.toast.add({ severity: 'info', summary: 'Nothing changed', detail: `No field of ${u.userId} differs from the stored account.` });
            this.editOpen.set(false);
            return;
        }
        this.saving.set(true);
        this.dialogError.set(null);
        this.api.patchUser(u.userId, body).subscribe({
            next: (saved) => {
                this.saving.set(false);
                this.editOpen.set(false);
                this.toast.add({ severity: 'success', summary: 'User saved', detail: `${saved.userId}: ${Object.keys(body).join(', ')} updated.` });
                this.loadUsers();
            },
            error: (err) => {
                this.saving.set(false);
                this.dialogError.set(apiErrorText(err, IDENTITY_DOWN));
            }
        });
    }

    /** PATCH /auth/admin/users/{userId} { unlock: true }; the dialog stays open for further edits. */
    unlock(): void {
        const u = this.target();
        if (!u || this.unlocking()) return;
        this.unlocking.set(true);
        this.dialogError.set(null);
        this.api.patchUser(u.userId, { unlock: true }).subscribe({
            next: (saved) => {
                this.unlocking.set(false);
                this.target.set(saved);
                this.toast.add({ severity: 'success', summary: 'Account unlocked', detail: `${saved.userId} can sign in again.` });
                this.loadUsers();
            },
            error: (err) => {
                this.unlocking.set(false);
                this.dialogError.set(apiErrorText(err, IDENTITY_DOWN));
            }
        });
    }

    // ── activate / deactivate ───────────────────────────────────────────

    confirmActive(u: AdminUser): void {
        const next = !u.active;
        this.confirm.confirm({
            header: next ? 'Activate account' : 'Deactivate account',
            message: next ? `${u.name} (${u.userId}) will be able to sign in again.` : `${u.name} (${u.userId}) will be signed out everywhere and cannot sign in until the account is activated again.`,
            icon: 'pi pi-question-circle',
            acceptLabel: next ? 'Activate' : 'Deactivate',
            rejectLabel: 'Cancel',
            acceptButtonProps: { severity: next ? 'success' : 'danger' },
            rejectButtonProps: { severity: 'secondary', outlined: true },
            accept: () => this.setActive(u, next)
        });
    }

    /** PATCH /auth/admin/users/{userId} { active }. */
    setActive(u: AdminUser, active: boolean): void {
        this.togglingActive.set(u.userId);
        this.api.patchUser(u.userId, { active }).subscribe({
            next: (saved) => {
                this.togglingActive.set(null);
                this.toast.add({ severity: 'success', summary: saved.active ? 'Account activated' : 'Account deactivated', detail: `${saved.userId} is now ${saved.active ? 'active' : 'inactive'}.` });
                this.loadUsers();
            },
            error: (err) => {
                this.togglingActive.set(null);
                this.toast.add({ severity: 'error', summary: active ? 'Not activated' : 'Not deactivated', detail: apiErrorText(err, IDENTITY_DOWN) });
            }
        });
    }

    // ── roles ───────────────────────────────────────────────────────────

    openRoles(u: AdminUser): void {
        this.target.set(u);
        this.rolesForm.reset({ roles: [...u.roles] });
        this.dialogError.set(null);
        this.rolesOpen.set(true);
    }

    /** PUT /auth/admin/users/{userId}/roles with the whole list. */
    saveRoles(): void {
        const u = this.target();
        if (!u || this.saving()) return;
        const roles = this.rolesForm.getRawValue().roles;
        this.saving.set(true);
        this.dialogError.set(null);
        this.api.setRoles(u.userId, roles).subscribe({
            next: (saved) => {
                this.saving.set(false);
                this.rolesOpen.set(false);
                const names = saved.roles.length ? saved.roles.map((k) => this.roleTitle(k)).join(', ') : 'no role';
                this.toast.add({ severity: 'success', summary: 'Roles saved', detail: `${saved.userId}: ${names}.` });
                this.loadUsers();
            },
            error: (err) => {
                this.saving.set(false);
                this.dialogError.set(apiErrorText(err, IDENTITY_DOWN));
            }
        });
    }

    // ── password ────────────────────────────────────────────────────────

    openPassword(u: AdminUser): void {
        this.target.set(u);
        this.passwordForm.reset({ password: '', confirm: '' });
        this.dialogError.set(null);
        this.passwordOpen.set(true);
    }

    /** POST /auth/admin/users/{userId}/password. */
    savePassword(): void {
        const u = this.target();
        if (!u || this.saving()) return;
        const v = this.passwordForm.getRawValue();
        if (this.passwordForm.invalid) {
            this.passwordForm.markAllAsTouched();
            this.dialogError.set('Enter the new password twice.');
            return;
        }
        if (v.password !== v.confirm) {
            this.dialogError.set('The two passwords do not match.');
            return;
        }
        this.saving.set(true);
        this.dialogError.set(null);
        this.api.setPassword(u.userId, v.password).subscribe({
            next: () => {
                this.saving.set(false);
                this.passwordOpen.set(false);
                this.toast.add({ severity: 'success', summary: 'Password set', detail: `Password set for ${u.userId}` });
            },
            error: (err) => {
                this.saving.set(false);
                this.dialogError.set(apiErrorText(err, IDENTITY_DOWN));
            }
        });
    }
}
