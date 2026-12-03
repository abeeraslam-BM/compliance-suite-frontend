import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { LoginService } from '@/core/services/login.service';

/** The empty path: go to the first page the user may open (`LoginService.homeUrl()`). */
export const homeGuard: CanActivateFn = () => inject(Router).parseUrl(inject(LoginService).homeUrl());
