# Gateway and sign-in integration plan

Date: 2026-12-01. Source: `compliance-suite-gateway/docs/FRONTEND_NOTES.md` and the gateway README
(alpha skeleton, 30 Nov). This replaces the earlier token-based plan in `standalone-plan.md`.

## What the gateway decides for the front end

| Topic | Decided by the gateway | What the shell does today |
|---|---|---|
| Proof of sign-in | Two HttpOnly cookies, `suite_access` (15 min) and `suite_refresh` (8 h). The app stores nothing. | Session object in `sessionStorage` |
| Sign-in call | `POST /auth/login` `{userId, password}`; one neutral `401` for every failure | Hash compared in the browser against `users.json` |
| Who am I | `GET /auth/me/profile` → name, email, department, `roles[]`, `permissions[]` | Read from the session object |
| Identity headers | The gateway strips whatever the browser sends and stamps `X-User-ID`, `X-User-Roles`, `X-User-Permissions`, `X-Tenant-ID`, `X-Request-ID` | Interceptor writes five headers |
| Access | Per route, by permission `SCREEN:ACTION`; menus built from `permissions[]`, never role names | Menu and guards by role name |
| Roles in the alpha | `officer` (Compliance Officer, 18 permissions) and `admin` (Administrator, suite management only, no compliance data) | Administrator, Compliance Officer, Reader |
| Expiry | `401` → one shared `POST /auth/refresh`, retry once; refresh `401` → login page | Not handled |
| Forbidden | `403` → message, no retry; on an unexpected `403` reload the profile and redraw the menu | Error toast |
| Idle | The app signs out after 15 min idle by calling `POST /auth/logout` | `IdleService` already does 15 min; must call the endpoint |
| Addresses | One address, `http://localhost:8080`, four prefixes `/auth`, `/crawlerapi`, `/uc15api`, `/policyapi` | Two prefixes to two ports |
| Serving the app | The gateway serves the built files from `gateway/www/` | Own nginx image |
| CSP | Scripts, styles, fonts, calls and images from the app's address only; no CDNs | `index.html` has no CDN links; fonts are bundled |
| Users screen | Full admin endpoints under `/auth/admin/*`, with rules (never on yourself, last-admin guard, password 12 to 128) | Placeholder |

## Code changes, in order

Everything stays in `core/`, `pages/auth/` and the proxy files. Feature folders change only where a
call hits a route the gateway does not expose (section 4).

| # | File | Change |
|---|---|---|
| 1 | `proxy.conf.json` | One target. Until the gateway runs with the real backends: `/auth` → `http://127.0.0.1:8090`, `/crawlerapi` → `:8000`, `/policyapi` → `:8108` (UC-108's port behind the gateway). When the gateway runs: all four prefixes → `http://localhost:8080`. |
| 2 | `core/models/app-user.model.ts` | `UserSession` becomes the profile shape: `userId, name, email, department, designation, roles[], permissions[]`. `ROLES` is replaced by a `PERMISSIONS` constant holding the codes the app tests. |
| 3 | `core/services/local-auth.service.ts` → `auth.service.ts` | Same surface (`session`, `isAuthenticated`, `login`, `logout`, `hasAny…`). Body: `login` posts to `/auth/login`, then loads `/auth/me/profile` into the signal. `logout` posts to `/auth/logout`, clears the signal. New `restore()` on app start: `GET /auth/me/profile`; `401` means signed out. `hasPermission(code)` replaces `hasAnyRole`. Fail closed: no permissions until the profile has loaded. |
| 4 | `app.config.ts` | `APP_INITIALIZER` (or `provideAppInitializer`) calls `restore()` so the guards see the session on a page refresh. |
| 5 | `core/interceptors/identity-headers.interceptor.ts` | Deleted. The gateway stamps identity. |
| 6 | `core/interceptors/session.interceptor.ts`, new | `401` on any call except `/auth/login` and `/auth/refresh`: run one shared refresh (a single in-flight observable all callers wait on), then retry the original request once. Refresh `401`: clear the session, go to login with the return URL. `403`: toast "You do not have access", and reload the profile once. |
| 7 | `core/interceptors/globalinterceptor.interceptor.ts` | Skip the generic toast for `401` and `403`, now handled above. |
| 8 | `core/guards/auth.guard.ts`, `role.guard.ts` → `permission.guard.ts` | Auth guard carries the requested URL as `returnUrl`. Permission guard reads `data.permission` instead of `data.roles`. |
| 9 | `core/config/menu.ts` | Each row names its permission (table in section 3). `MenuService` filters by `hasPermission`. |
| 10 | `pages/auth/login` | Same form. On success go to `returnUrl` or home. On failure one message: "Sign-in failed. Check your details or try again later." |
| 11 | `core/services/idle.service.ts` | Unchanged; `LoginService.logout()` now posts to `/auth/logout` first. |
| 12 | `features/admin/users` | Real screen against `/auth/admin/users` and `/auth/admin/roles`: list, create, edit, disable, unlock, set roles, reset password; own row read-only; confirmation text says disabling or resetting signs the user out everywhere. |
| 13 | `public/config/users.json`, `core/utils/sha256.ts` | Deleted once the identity service runs locally. One sign-in path. |
| 14 | `nginx.conf`, `Dockerfile` | Kept for now; the gateway serves `dist/` from `gateway/www/`, so the image may be dropped in phase 4. |
| 15 | `docs/07-gateway-sign-in.md` | The contract, the checks. |

## Menu and route permissions

| Screen | Permission | Officer | Admin |
|---|---|---|---|
| Overview | `SUITE.OVERVIEW:VIEW` | yes | no |
| Compliance Library, Rule List, Regulation detail | `UC2.LIBRARY:VIEW` | yes | no |
| Regulatory Update Queue, Change review | `UC2.LIBRARY:VIEW`; accept/reject buttons need `UC2.CHANGE:APPROVE` | view only | no |
| Sync Configuration | `UC2.LIBRARY:VIEW` to open; Sync now and schedule need `UC2.SYNC:EDIT`; scheduler jobs need `UC2.SCHEDULER:VIEW` | view only | jobs only |
| Analysis Queue | `UC15.ANALYSIS:VIEW`; start needs `UC15.ANALYSIS:ADD` | yes | no |
| Requirement and Activity Registers | `UC15.ANALYSIS:VIEW` | yes | no |
| Policies and Procedures | `UC108.POLICY:VIEW`; upload needs `UC108.POLICY:ADD` | yes | no |
| Compliance Checks | `UC108.CHECK:ADD` | yes | no |
| Ask the Library | `UC108.ASK:ADD` | yes | no |
| Users and Roles | `SUITE.USERS:VIEW`; edits need `SUITE.USERS:EDIT` | no | yes |
| Application Settings | `SUITE.SETTINGS:EDIT` | no | yes |
| Service Health | `SUITE.HEALTH:VIEW` | no | yes |

Consequences to accept or raise:
- An Administrator sees only the Administration group. There is no compliance data in that role.
- No Reader role in the alpha. The `reader` dev user has no counterpart.
- Nobody holds `UC2.CHANGE:APPROVE` or `UC2.SYNC:EDIT` yet (Content Manager, not built), so the
  update queue is read-only and Sync now is hidden until that role exists.

## UC-02 calls that need attention

The gateway exposes 36 of the crawler API's 80 routes. Against `crawler-api.service.ts`:

| Call | Gateway | Action |
|---|---|---|
| `GET /health` (Sync page) | not exposed | Replace with `GET /trigger/regulators/status`, or drop the health card |
| `POST /update-status/regulations` (Regulation detail, "save status") | not exposed (legacy) | Remove the status editor from the detail page, or ask for `PUT /regulations/{id}` (`UC2.REGULATION:EDIT`, nobody holds it yet) |
| `GET /trigger/monitor/{job}`, `GET /scheduler/jobs` | `UC2.SCHEDULER:VIEW` (admin only) | Show the scheduler panel only with that permission |
| `GET /metrics` (Update queue totals) | `SUITE.HEALTH:VIEW` (admin only) | Compute pending totals from `/runs` instead, or hide the strip for officers |
| `POST .../decision`, `POST /runs/{id}/decisions` | `UC2.CHANGE:APPROVE` (nobody yet) | Buttons behind the permission; `reviewed_by` filled from `/auth/me`, never typed |
| `POST /trigger/regulators` | `UC2.SYNC:EDIT`, 5 a minute | Button behind the permission |
| Everything else | `UC2.LIBRARY:VIEW` | No change |

## Steps

Status 2026-12-01: steps 1 and 2 done (`docs/07-gateway-sign-in.md`); the login page moved to
`/login`; the local login was deleted rather than kept behind a flag. Steps 3 to 6 open.

Decision 2026-12-02: **every screen is built with every function first; per-button restriction
comes later**, once management confirms the roles and their responsibilities (gateway README,
"The other roles"). Until then the menu and the routes keep the group permissions already in
place (they match the gateway's route files and cost nothing), nothing inside a screen is hidden
by permission, and a dual-role account (`admin,officer`) is used for development. Step 3 below
therefore means: make every UC-2 call work against the API, not hide the ones a role lacks.

1. Set up the identity service on this laptop from the gateway README (venv, `.env`, `create-admin`,
   `create-user` for an officer) and run it on port 8090. Confirm `POST /auth/login` from the API page.
2. Code changes 1 to 11. Check: sign in, refresh the page and stay signed in, menu per user, idle sign-out,
   wrong password message, `401` after 15 minutes leads to a silent refresh.
3. Section 4 adjustments in the UC-02 pages.
4. Users screen (change 12).
5. Delete the local login (change 13). Docs.
6. When the gateway runs with the real backends: proxy to `:8080` only, run the gateway's `smoke.py`,
   then build `dist/` into `gateway/www/` and open the suite at `http://localhost:8080`.

Estimate: steps 1 and 2 one day, 3 and 4 one day, 5 and 6 half a day.

## Open with the gateway owner

- Reader role, and compliance read access for Administrator, if wanted.
- The refresh cookie's path (`/auth/refresh`); the app must call exactly that path.
- Whether the gateway or the app owns the `returnUrl` after sign-in (app, in this plan).
- Whether our nginx image is still needed once `gateway/www/` serves the build.
- `/health` for the Service Health screen: `GET /auth/health` exists; a crawler health route is not exposed.
