import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, inject, provideAppInitializer } from '@angular/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter, withEnabledBlockingInitialNavigation, withInMemoryScrolling } from '@angular/router';
import Aura from '@primeng/themes/aura';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { appRoutes } from './app.routes';
import { globalinterceptorInterceptor } from '@/core/interceptors/globalinterceptor.interceptor';
import { sessionInterceptor } from '@/core/interceptors/session.interceptor';
import { AuthService } from '@/core/services/auth.service';

/**
 * Application-wide providers. On start the app asks the identity service whether a sign-in exists
 * (`AuthService.restore()`), so a page refresh keeps the user signed in. The first navigation starts
 * at the same time, not afterwards, so every guard waits on `AuthService.whenRestored()`.
 * HTTP carries two interceptors: the error toast, and the session one (refresh on 401, message on
 * 403). The order matters: the session interceptor is the inner one, so a call it retries after a
 * refresh never reaches the toast.
 */
export const appConfig: ApplicationConfig = {
    providers: [
        provideAppInitializer(() => inject(AuthService).restore()),
        provideRouter(
            appRoutes,
            withInMemoryScrolling({
                anchorScrolling: 'enabled',
                scrollPositionRestoration: 'enabled'
            }),
            withEnabledBlockingInitialNavigation()
        ),
        provideHttpClient(withFetch(), withInterceptors([globalinterceptorInterceptor, sessionInterceptor])),
        provideAnimationsAsync(),
        providePrimeNG({
            theme: { preset: Aura, options: { darkModeSelector: '.app-dark' } }
        }),
        MessageService
    ]
};
