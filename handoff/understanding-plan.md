# What to understand to build the standalone system

Status date: 2026-11-27. Companion to `standalone-plan.md` (what to build) and `build-plan.md`
(who does it when). This file is the list of things the person leading the build has to understand,
in the order they come up. Each aspect says what it is, where it lives in the repository, what the
standalone system changes about it, and a check that proves the point has landed.

## 1. How the app starts

What: `src/index.html` loads `src/main.ts`, which bootstraps `app.component.ts` with
`app.config.ts`. The config is the one place every application-wide decision is made: router,
HTTP client with its interceptor chain, animations, PrimeNG theme, the toast message service.

Understand: provider order; the interceptor list runs left to right on the request and right to left
on the response; a lazy route only downloads its code when first visited.

Changes: the interceptor list shrinks to two entries (see aspect 5). Nothing else.

Check: you can say which line in `app.config.ts` gives the app its theme, which gives it the proxy
headers, and why removing the mock interceptor breaks login until aspect 3 is done.

## 2. The System X2 look

What: PrimeNG Aura preset with the layout service's defaults (primary colour, surface, dark mode
class `.app-dark`, menu mode), the Sass under `src/assets/layout/` (variables for light and dark,
one file per sidebar mode, topbar, breadcrumb, profile), `src/styles.scss`, `src/tailwind.css`, and
the layout components in `src/app/layout/components/` (layout, topbar, sidebar, menu, menu item,
breadcrumb, profile menu, configurator).

Understand: the look is not in any feature code. It comes from `layout.service.ts` plus the Sass.
The configurator is the panel that lets a user change theme and menu mode at runtime; it writes to
the same service. PrimeNG components pick up the preset automatically; Tailwind utilities handle
spacing and grid.

Changes: none. The rule for the whole build is that no file in `layout/` or `assets/layout/` is
edited, and no feature defines its own colours.

Check: open the configurator, switch to dark mode and to the slim sidebar, and name the Sass file
and the service field each switch touched.

## 3. Login and session

What today: `pages/auth/components/login/` posts to the platform Identity service with the
password encrypted (`core/encryption/`, RSA public key then AES), the tenant comes from the URL,
the token is an HttpOnly cookie, `login.service.ts` and `auth.service.ts` wrap the calls,
`current-user.service.ts` holds the signed-in user, `idle.service.ts` with `idle-warning.component`
signs out after inactivity, `core/guards/auth.guard.ts` calls the Identity "me" endpoint and
redirects to the tenant login. The local mock interceptor answers all of that in the browser.

Understand: which of these the layout needs (login service, idle service, current user service, the
idle warning) and which only the platform needed (encryption, tenant, token refresh, guest guard's
tenant redirect, config-right guards).

Changes: one `LocalAuthService` replaces the login and auth services. Users come from
`assets/config/users.json` (username, display name, roles, password hash). The session is an object
in `sessionStorage` (user, roles, signed-in time). The login page keeps its template and calls the
new service. The auth guard reads the session instead of calling an endpoint and redirects to
`/auth/login`. After sign-in the app lands on `/regulatory/library`. The idle service stays.
This is a gate, not security; the identity server that replaces it later is one service swap.

Check: sign in, refresh the page and stay signed in, open a new tab and be asked to sign in again
(sessionStorage is per tab; decide whether that is wanted), sign out, and watch the guard send
`/regulatory/library` back to the login page.

## 4. Menu, breadcrumbs and roles

What today: `layout/service/app.menu.service.ts` fetches the menu rows from the platform
Configuration service into the models in `layout/models/` (`RouteInfo`, `MenuRouteInfo`);
`app.menu.ts` and `app.menuitem.ts` render them; `shared/pipes/menu-title.pipe.ts` formats labels;
`app.breadcrumb.ts` builds the trail from each route's `data.breadcrumb`.

Understand: the menu components only need a list in the `MenuRouteInfo` shape. The breadcrumb needs
nothing from the menu; it reads the route tree.

Changes: a menu model in code (`core/menu.ts`) with label, icon, router link and the roles allowed,
filtered by the current user's roles and handed to the existing components in the same shape. A
`roleGuard` reads `data.roles` on a route. Menu label and breadcrumb label are the same string.

Check: sign in as a reader and the Administration group disappears; type its URL and the role guard
sends you to not-found.

## 5. HTTP, interceptors and the proxy

What today: five interceptors. Global (sets credentials and tenant header, shows error toasts),
token refresh (recovers a 401 through the platform), config audit (platform audit header), local
mock (fakes the platform), crawler identity (adds `X-Request-ID`, `X-User-ID`, `X-User-Roles`,
`X-Use-Case`, `X-Client-App` to crawler API calls). `proxy.conf.json` maps `/crawlerapi` to port
8000 and strips the prefix.

Understand: a functional interceptor is one function that sees every request; the identity headers
are how the backends know who acted without any authentication of their own; the proxy exists only
under `npm start`, in production nginx does the same job.

Changes: keep a trimmed global interceptor (error toast only) and the identity interceptor, now
reading the user from the session and applying to both prefixes. Delete the other three. Add
`/policyapi` to port 8001 in the proxy.

Check: in the browser network tab, one request to `/crawlerapi/health` and one to
`/policyapi/health` both return 200 and carry the identity headers.

## 6. The two backends

What: the crawler API (`apis/pipeline_api.py` in the UC-02 repository) serves UC-02 and every
UC-15 endpoint. The policy API (`api/app.py` in the UC-108 backend repository) serves UC-108 and
reads the UC-02 library itself through its `config/agent.yml`. Both default to port 8000, so the
policy API runs on 8001 for this system; only the uvicorn command differs.

Understand: neither API authenticates; the policy API does not call the crawler API, it reads the
database; the endpoint list per screen is in `standalone-plan.md`. Known gaps: no cross-regulation
requirement or activity list, no text search, no scope or schedule endpoint, no add or edit for
requirements and activities.

Changes: none in either backend.

Check: both health endpoints answer on their ports and the policy API's regulatory library root
endpoint returns the same roots the crawler API does.

## 7. The organisation's feature template

What: one folder per feature under `features/` with `pages/`, `components/`, `models/`,
`services/`, `utils/` and one `*.routes.ts`. One `@Injectable({ providedIn: 'root' })` service per
API with a `readonly baseUrl` and one method per endpoint. Models named and shaped exactly as the
API returns them. Labels in `utils/display.ts`. No `any`. Prettier before every pull request.
`features/regulatory-library/` is the reference implementation.

Understand: why the service is the only place HTTP happens (components stay testable and the API
can move), why models mirror the API (no translation layer to maintain).

Changes: none. Every new feature (analysis, policy-compliance, admin, overview) follows it.

Check: read `pages/rules/rule-list.component.ts`, its template and `crawler-api.service.ts` and
trace one table row from the endpoint to the screen.

## 8. Angular pieces you must be fluent in

Each with the file in this repository that shows it:

| Concept | Where it shows |
|---|---|
| Standalone component, `imports` array, template control flow (`@if`, `@for`) | `pages/rules/rule-list.component.ts` and `.html` |
| Signals, `computed`, `input()`, `output()` | `pages/updates/update-queue.component.ts`, `components/library-tree/` |
| `inject()` and dependency injection | any service, `layout.service.ts` |
| `HttpClient` typed calls, RxJS `subscribe`, `forkJoin`, `switchMap`, `timer`, `takeUntilDestroyed` | `services/crawler-api.service.ts`, `pages/sync/sync-config.component.ts` |
| Lazy routes, `data`, route parameters, `ActivatedRoute` | `regulatory-library.routes.ts`, `pages/regulation/` |
| Guards and functional interceptors | `core/guards/`, `core/interceptors/` |
| Reactive forms (login, admin editors, regulation add and edit) | login component; new in admin |
| PrimeNG table, tree, dialog, select, tabs, toast | the same pages; `MessageService` in `app.config.ts` |
| Tailwind utilities for layout and spacing | every template |
| `sessionStorage` and `localStorage` wrappers | `sync-scope.service.ts`, `localstorageshared.service.ts` |

Check: for each row you can open the file and explain the concept from it without the docs.

## 9. UC-02 module

What: library tree, regulation detail with document viewer and text diff, rule list, update queue,
change review, sync configuration. State that lives in the browser: the sync scope in
`localStorage` under `uc02.sync-scope.v1`.

Understand: what the API gives per screen and what the screen computes (diff, grouping, counts);
which screens poll (sync, update queue) and how the polling stops.

Changes: add alerts, regulator status and staleness, regulation add, edit and upload, version
activation, scheduler and health, admin cache tools. Same patterns as the rule list.

Check: every existing screen loads from the running API with no console errors; empty and error
states show.

## 10. UC-15 screens

What: analysis queue (runs with analysis status, start analysis, batch progress), regulation
analysis detail (requirements with nested activities, analysis versions, executive summary,
requirement detail), read-only requirement and activity registers, later gap analysis.

Understand: start is a POST, progress is a GET polled on a timer until a terminal status; the
registers have no cross-regulation endpoint so they are built from per-regulation calls (and that
is the backend gap to raise); versions have an active flag that the PATCH changes.

Changes: all new, in `features/analysis/`, against the crawler API.

Check: start an analysis on one regulation, watch the progress update, see the requirements appear
in the detail and in the register.

## 11. UC-108 port

What: the `policy-compliance` feature in the UC-108 front end (28 components: home, checks hub,
library, upload, document, regulation checks new, bulk, check and finding, policy checks, ask,
configuration, report template). It already targets `/policyapi`.

Understand: which of its imports reach outside the feature (core services, platform compliance
feature, shared components) and which of those exist in this shell after aspect 3 and 5.

Changes: copy the folder, keep `baseUrl` values, replace platform imports with the local
equivalents, add routes and menu entries, run against port 8001. The older `policy`,
`policy-check` and `regulation-check` demo features are not ported.

Check: `ng build` is clean after the copy, and the library page shows the UC-02 roots.

## 12. Administration

What: users and roles editor, application settings, health page for both backends.

Understand: the app cannot write to `assets/` at runtime, so the editor keeps its changes in
`localStorage` and offers an export of the JSON file that replaces `users.json` on the next
deployment. Settings (API prefixes, review defaults, schedule preference) follow the same pattern.
This is the agreed interim until the identity server exists.

Changes: all new, in `features/admin/`, under the Administration menu group, role-guarded.

Check: add a user, sign out, sign in as that user, export the file and diff it against `users.json`.

## 13. Build, run and ship

What: `npm start` (serve with proxy), `npm run build` (production bundle, budgets in
`angular.json`), `npm run format`, `npm test`. Production: a multi-stage Dockerfile that builds the
bundle and serves it from nginx with two upstreams from environment variables
(`CRAWLER_API_UPSTREAM`, `POLICY_API_UPSTREAM`).

Understand: the proxy file is dev only; nginx is the proxy in production; a runtime config file
under `assets/config/` beats `environment.ts` when the same image must point at different backends.

Changes: proxy gains the second prefix; nginx and Dockerfile are written new.

Check: `docker build` then run the image with both upstreams set and sign in through it.

## 14. Working practice

Branch per task, pull request into `main`, the other developer reviews, the repository owner merges
and pushes. Definition of done for a screen: route and menu entry, loads from the real API, empty
and error states, no console errors, `ng build` clean, listed in the README table. No new packages
without agreement. `handoff/` is kept current: `spec.md` for state, `standalone-plan.md` for
scope, `build-plan.md` for schedule, this file for understanding.

## Order to take these in

| When | Aspects | Why then |
|---|---|---|
| Before day 1 | 1, 2, 7, 8 | reading only; the shell and the template |
| Day 1 | 3, 4, 5 | the phase 0 shell is exactly these three |
| Day 2 | 6, 12, 13 | admin and health need both backends up |
| Days 3 to 5 | 11 | the port |
| Days 6 to 8 | 10 | new screens |
| Throughout | 9, 14 | the reference module and the practice |

## Glossary

- Shell: layout, topbar, sidebar, menu, breadcrumb, theme, login. Everything that is not a feature.
- Feature: one folder under `features/` with its own routes, owned by one person.
- Interceptor: a function that sees every HTTP request and response.
- Guard: a function that decides whether a route may open.
- Proxy prefix: the path start (`/crawlerapi`, `/policyapi`) that the dev server or nginx maps to a backend port.
- Session: the signed-in user object in `sessionStorage`; replaced by the identity server's token later.
- Preset: the PrimeNG theme definition (Aura) that gives every component its colours.
