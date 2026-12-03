import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { Fluid } from 'primeng/fluid';
import { IconField } from 'primeng/iconfield';
import { InputIcon } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { RippleModule } from 'primeng/ripple';
import { AppConfigurator } from '@/layout/components/app.configurator';
import { LayoutService } from '@/layout/service/layout.service';
import { AuthService, LoginResult } from '@/core/services/auth.service';
import { LoginService } from '@/core/services/login.service';

const MESSAGES: Record<Exclude<LoginResult, 'ok'>, string> = {
    failed: 'Sign-in failed. Check your details or try again later.',
    tooMany: 'Too many attempts. Wait a minute and try again.',
    unavailable: 'Sign-in is unavailable: the identity service did not answer. See the browser console.'
};

/**
 * Sign-in page. Same template as the System X2 login (logo, two fields, configurator); the form
 * goes to the suite's identity service through AuthService. The service never says why a sign-in
 * failed (wrong password, locked, disabled and unknown user all look the same), so one neutral
 * message is shown. After sign-in the user returns to the page they asked for (`returnUrl`) or
 * lands on the first page they may open.
 */
@Component({
    selector: 'app-login',
    standalone: true,
    imports: [ReactiveFormsModule, CommonModule, ButtonModule, InputTextModule, RouterModule, RippleModule, InputIcon, IconField, Fluid, AppConfigurator],
    templateUrl: './login.component.html',
    styleUrl: './login.component.scss'
})
export class LoginComponent {
    layoutService = inject(LayoutService);
    private auth = inject(AuthService);
    private loginService = inject(LoginService);
    private router = inject(Router);
    private route = inject(ActivatedRoute);

    readonly form = new FormGroup({
        userId: new FormControl('', { nonNullable: true, validators: Validators.required }),
        password: new FormControl('', { nonNullable: true, validators: Validators.required })
    });

    readonly submitting = signal(false);
    readonly error = signal<string | null>(null);
    readonly currentYear = new Date().getFullYear();

    onSubmit(): void {
        if (this.submitting()) return;
        this.form.markAllAsTouched();
        if (this.form.invalid) {
            this.error.set('Enter your user id and password.');
            return;
        }
        this.error.set(null);
        this.submitting.set(true);
        const { userId, password } = this.form.getRawValue();
        this.auth.login(userId, password).subscribe((result) => {
            this.submitting.set(false);
            if (result === 'ok') {
                this.router.navigateByUrl(this.returnUrl() ?? this.loginService.homeUrl());
                return;
            }
            this.error.set(MESSAGES[result]);
            this.form.controls.password.reset();
        });
    }

    /** Only a path inside this app is honoured; anything else is ignored. */
    private returnUrl(): string | null {
        const url = this.route.snapshot.queryParamMap.get('returnUrl');
        return url && /^\/(?!\/)/.test(url) && !url.startsWith('/login') ? url : null;
    }
}
