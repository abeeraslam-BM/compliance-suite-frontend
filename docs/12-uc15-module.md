 # 12. Adding the UC-15 compliance analysis module

Date: 2026-12-03. For the developer who builds the Compliance Analysis screens (UC-15) into this
front end. It lists the steps the UC-02 and UC-108 modules followed, so the third module lands
the same way. Read `docs/00-start-here.md`, `docs/08-uc2-complete.md` (a module built here) and
`docs/09-uc108-port.md` (a module ported here) first; this page assumes them.

## What already exists for UC-15

| Piece | Where | State |
|---|---|---|
| Feature folder | `src/app/features/analysis/` | only `analysis.routes.ts`, three placeholder routes: `queue`, `requirements`, `activities` |
| Mount | `src/app.routes.ts`, path `analysis`, breadcrumb "Compliance Analysis", permission `UC15.ANALYSIS:VIEW` | done |
| Menu | `src/app/core/config/menu.ts`, group Compliance Analysis, rows 41 to 43 | done; add rows for new screens |
| Permission codes | `src/app/core/models/app-user.model.ts`, `PERMISSIONS.uc15*` | four codes; the gateway's `routes/uc15.yaml` has more (below) |
| Overview tile | `src/app/features/overview/` "Requirements to review" | shows "—" until the module exists |
| Library link | Requirements tab on the in-place record (`pages/library/library-browse.component`) and on Regulation detail | a note pointing to UC-15; replace with the real data |
| Backend prefix | none yet | add `/uc15api` (below) |

## The backend contract

The gateway route file `compliance-suite-gateway/gateway/routes/uc15.yaml` is the contract: UC-15
is its own service, prefix `/uc15api`, upstream port 8015, paths under `/v1/`. Anything the
screens call must be in that file, or the gateway refuses it. Routes it lists today:

| Route | Permission |
|---|---|
| `GET /v1/analyses`, `/v1/analyses/activity`, `/v1/analyses/{job_id}`, `.../requirements`, `.../requirements/{local_id}`, `.../activities`, `.../flags`, `.../sections` | `UC15.ANALYSIS:VIEW` |
| `GET /v1/analyses/{job_id}/export` | `UC15.ANALYSIS:EXPORT` |
| `POST /v1/analyses`, `POST /v1/analyses/upload` (80 MB) | `UC15.ANALYSIS:ADD` |
| `POST /v1/analyses/{job_id}/cancel`, `/archive`, `/restore` | `UC15.ANALYSIS:EDIT` |
| `POST /v1/feedback` | `UC15.CORRECTION:ADD` |
| `GET /v1/feedback`, `POST /v1/feedback/{feedback_id}/review` | `UC15.CORRECTION:APPROVE` |
| `POST /v1/admin/pause`, `/resume` | `UC15.SERVICE:EDIT` |
| `GET /v1/about` | `SUITE.HEALTH:VIEW` |

Note the earlier plans (`handoff/standalone-plan.md` phase 2, `docs/00`) described UC-15 as
analysis endpoints inside the crawler API. That is no longer the shape: the analysers are a
separate UC-15 service behind `/uc15api`. Build against the route file, and raise anything missing
with the UC-15 backend owner rather than calling the crawler API's analysis routes.

## Steps, in order

1. **Wire the prefix.** Add `/uc15api` to `proxy.conf.json` (target `http://localhost:8015`,
   prefix stripped, like `/policyapi`), a `location /uc15api/` block to `nginx.conf` with a
   `UC15_API_UPSTREAM` variable, and the variable's default to the `Dockerfile`. Update the
   README's "Run locally" block and `docs/11-run-locally.md` with how the UC-15 service starts.
2. **Models.** `features/analysis/models/analysis.model.ts`: one interface per response, named
   and shaped as the API returns them (snake_case fields kept). No renaming to camelCase.
3. **Service.** `features/analysis/services/uc15-api.service.ts`, `@Injectable({ providedIn:
   'root' })`, `readonly baseUrl = '/uc15api'`, one method per route, each with a one-line
   docstring naming the backend route (`/** GET /v1/analyses: ... */`). Components never build
   URLs or call `HttpClient`. Polling that must not toast on failure sends the
   `SUPPRESS_ERROR_TOAST` context token from `core/interceptors/globalinterceptor.interceptor`.
4. **Permissions.** Add the missing codes to `PERMISSIONS` (`uc15AnalysisEdit`,
   `uc15AnalysisExport`, `uc15ServiceEdit`), the same names as the route file. Put the view code
   on each route's `data.permission`. Buttons are gated by code (`hasPermission(PERMISSIONS.x)`)
   since 2026-12-10; this module did so from the start for start, register and export.
5. **Screens.** Replace each placeholder's `loadComponent` in `analysis.routes.ts` with the real
   page under `features/analysis/pages/<name>/`; the breadcrumb string stays and must equal the
   menu label. Shared pieces go in `features/analysis/components/`; helpers in `utils/`. Standalone
   components, signals and `computed` for state, `*ngIf` / `*ngFor` as the rest of the app, PrimeNG
   19 components only, Tailwind utilities for spacing, no colours of the feature's own, nothing
   under `src/app/layout/` or `src/assets/layout/` edited. Loading, empty and error states on every
   screen, with the API's own `detail` text shown (`apiErrorText` in the UC-02 utils is the model).
6. **Menu.** One row per screen in `menu.ts`, group 4, label identical to the breadcrumb.
7. **Join the modules.** Replace the Requirements tab notes in Library Details and Regulation
   detail with the regulation's analysis from UC-15 (the regulation id is the key both sides
   hold); fill the Overview tile "Requirements to review" from `GET /v1/analyses`. Add the UC-15
   service to Service Health (`features/admin/services/suite-health.service.ts`, probe
   `GET /uc15api/v1/about`) and a card to Application Settings if UC-15 has settings.
8. **Verify** against the running service, not stubs: a headless browser walk through every
   screen (the UC-02 work used Playwright scripts with the `/auth` routes stubbed; keep them out of
   the repo), zero console errors, `npx ng build` clean.
9. **Document.** `docs/13-uc15-module.md` with the same sections as docs/08 and 09: the screens
   table (screen, route, backend routes, what it does), the decisions taken, backend points to
   raise with the UC-15 owner, and a numbered check list. Add the screens to the README table, a
   CHANGELOG entry, and update `handoff/standalone-plan.md` phase 2 to "done".
10. **Before the pull request.** `npm run format`; no new npm package without agreement; no `.env`,
    logs, screenshots or scratch scripts in the commit.

## What not to do

- No LLM model picker or prompt editing on any screen; the UC-15 service owns that.
- No calls to the crawler API's analysis routes (`/regulation/{id}/analyze`,
  `/compliance-analysis-v2/...`): they are UC-15 code that still lives in the UC-2 repository and
  are not part of the gateway contract.
- No second copy of the signed-in user: read `AuthService` / `CurrentUserService`.
- No absolute backend URLs; the prefix is the contract.

## Check for this page

1. `features/analysis/` has `models/`, `services/`, `pages/`, `components/` and `analysis.routes.ts`
   with no placeholder left.
2. `grep -r "uc15api" src proxy.conf.json nginx.conf Dockerfile` shows the service, the proxy, nginx
   and the Dockerfile and nothing else.
3. Every menu label under Compliance Analysis equals its route breadcrumb.
4. Service Health shows a fourth card.
