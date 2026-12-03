# UC-02 standalone front end: handoff and specification

> **Scope changed on 2026-11-26; phase 0 built on 2026-11-27.** The system is now a standalone product (project name `standalone-system-frontend`) covering UC-02, UC-15 and UC-108 with its own login, menu and roles; see `standalone-plan.md`, and `docs/00-start-here.md` for the current shell. The mock interceptor, tenant login and platform modules this file mentions no longer exist. Sections 1 to 6 still describe the UC-02 module and its endpoints; section 7 no longer applies as written.

Status date: 2026-11-26. Written for the next agent or session that continues this repository.
Read this file first, then `README.md`, then the files it points at. Nothing here needs the
conversation that produced it.

## 1. What this is

A standalone Angular front end for UC-02 (crawl, store and review regulatory documents). It is a
pruned copy of the Risk Nucleus shell from the UC-108 policy-module front end
(`D:\AI\UC108\UC-108_policy-module_frontend`) with one use-case module,
`src/app/features/regulatory-library/`, that talks only to the UC-02 crawler API.

Repositories involved:

| Role | Path | Notes |
|---|---|---|
| This front end | `D:\AI\UC02\Latest\compliance-suite-frontend` | git initialised, **no commits yet**; the user makes every commit |
| Backend (crawler API) | `D:\AI\UC02\Latest\UC-2-Regulatory-Compliance-Library` | FastAPI, branch `main`; `apis/pipeline_api.py` mounts `apis/run_results_api.py` |
| Shell reference | `D:\AI\UC108\UC-108_policy-module_frontend` | conventions only; nothing UC-108-specific remains here (verified by grep) |

## 2. State at handoff

Done:
- Shell pruned to what the layout needs; project renamed `uc02-regulatory-library-frontend` in `package.json` and `angular.json`.
- Six screens built (library tree, regulation detail, rule list, update queue, change review, sync configuration), one API service, models, two interceptors, proxy, nginx and Dockerfile.
- `ng build` passes. The only warnings are inherited bundle-budget ones (initial bundle about 1.16 MB against a 1 MB warning budget; one configuration component stylesheet over its budget). They are not errors.
- `README.md` documents screens, endpoints, run instructions, layout, decisions and gaps. `CHANGELOG.md` has a 0.1.0 entry.

Not done:
- **Never run against the live API.** Every screen was written from the API source, not from observed responses. The first task is to start both sides and walk the flow (section 8).
- No unit tests for the new module. `ng test` runs whatever shell specs survived; none cover the regulatory library.
- Nothing committed. Do not commit; tell the user what to commit.

## 3. Run it

Backend, from the UC-02 repository (needs the local SQL Server copy of uc2-db and that repository's `.env`):

```
python -m uvicorn apis.pipeline_api:app --port 8000
```

Front end:

```
npm ci        # already done once; node_modules is present
npm start     # ng serve --proxy-config proxy.conf.json, http://localhost:4200
```

`proxy.conf.json` rewrites `/crawlerapi/*` to `http://localhost:8000/*`. The container does the
same through `nginx.conf` with `CRAWLER_API_UPSTREAM` (default `localhost:8000`, substituted by
nginx's envsubst at start; the Dockerfile copies `nginx.conf` to `/etc/nginx/templates/`).

Login: there is none locally. `src/app/core/interceptors/local-mock.interceptor.ts` answers every
`/api/*` call in the browser: `/api/Identity/me`, `/api/Identity/me/profile` (user `local`,
name "System Admin", profile `Administrator`), the menu rows, and an empty 200 for anything else.
The auth guard therefore passes and `/` redirects to `/regulatory/library`. The login page still
exists at `/auth/login/:tenantname`; submitting it lands on `/dashboards`, which does not exist in
this app (falls to `/notfound`). Small fix if the login page is ever needed: change the landing
route in `src/app/pages/auth/components/login/login.component.ts` to `/regulatory/library`.

## 4. Screens and behaviour

Menu (from the mock interceptor): Compliance Management → Compliance Library, Compliance Rule List;
Regulatory Update Review → Regulatory Update Queue, Sync Configuration; Administration →
Configuration (shell screen, untouched).

| Route | Component | Behaviour | Endpoints |
|---|---|---|---|
| `/regulatory/library` | `pages/library/library.component` | Landing: one card per country (regulator count, stored total) holding a tile per regulator (stored total; a cloud mark when the crawler registry knows the regulator, a pencil when it does not). A tile opens Library Details. Totals come from `GET /regulations?limit=1`, once for all countries and once per regulator (full-name filter). | `GET /categories/roots`, `GET /categories/children/{id}`, `GET /regulations`, `GET /trigger/regulators` |
| `/regulatory/library/browse/:categoryId` | `pages/library/library-browse.component` | Library Details: the country's tree on the left (`components/library-tree/`), the folder's sub-folders as tiles and its documents as a table on the right (reference, title with a text snippet, issued date, crawler mark). A document opens in place: reference, status, Synced or Added by hand, title, previous/next through the folder, Open record (the full page), Content tab (sandboxed viewer), Requirements tab (UC-15 note), Details and Source side card. Any folder id works as a deep link: the path is rebuilt through `/categories/subtree/{id}?include_descendants=false` one level at a time. | `GET /categories/children/{id}`, `GET /regulations/by-category/{id}`, `GET /categories/subtree/{id}`, `GET /regulation/{id}` |
| `/regulatory/library/:id` | `pages/regulation/regulation-detail.component` | Record fields; tabs Document / Versions / Details. Document tab renders `document_html` or `content_text` in the sandboxed viewer (cut at 600 000 characters). Versions tab lists versions and compares a chosen earlier version with the latest using the line diff. Status select (`active`, `inactive`) saves through the status endpoint. | `GET /regulation/{id}`, `GET /regulation/{id}/versions?include_details=true`, `POST /update-status/regulations` |
| `/regulatory/rules` | `pages/rules/rule-list.component` | Flat paged table (lazy `p-table`) over all regulations; country select (from roots) and regulator multiselect (from the registry); search, sort and the published-date range act on the loaded page only; row checkboxes, CSV export of the ticked rows or the page, saved view in the browser. | `GET /regulations?country&regulators&limit&offset`, `GET /categories/roots`, `GET /trigger/regulators` |
| `/regulatory/updates` | `pages/updates/update-queue.component` | Run selector (latest 100 runs, defaults to the newest run that has changes), pending counters from `/metrics`, filters by type / stage / regulator / text. Tree view groups regulator → `source_system` → changes; grid view has checkboxes and a bulk accept / reject dialog with a note. Each change links to the review page. Loads up to 500 changes per run. | `GET /runs?limit=100`, `GET /runs/{id}/changes?limit=500`, `POST /runs/{id}/decisions`, `GET /metrics` |
| `/regulatory/updates/:runId/changes/:changeId` | `pages/updates/change-review.component` | One change: run header, the regulation, diff of the previous stored version against the new one, accept / reject with a note, "next pending" navigation. | `GET /runs/{id}`, `GET /runs/{id}/changes`, `POST /runs/{id}/changes/{change}/decision`, `GET /regulation/{id}`, `GET /regulation/{id}/versions` |
| `/regulatory/sync` | `pages/sync/sync-config.component` | Four sections: 1 Connection (`/health` test, result remembered), 2 Catalogue (roots, children, registry with active / blocked / unwired status), 3 Scope (one country, ticked regulators, per-regulator counts via `/regulations?regulators=X&limit=1`), 4 Schedule (manual / daily time / weekly weekday, plus the read-only scheduler jobs). Save / discard write to browser storage. "Sync now" posts the ticked regulators and polls status every 10 s. Sync history lists the last 30 runs. | `GET /health`, `GET /trigger/regulators`, `GET /trigger/regulators/status`, `POST /trigger/regulators`, `GET /runs?limit=30`, `GET /scheduler/jobs` |

Vocabulary shown to users (`utils/display.ts`): change types `new` → New, `modified` → Amendment,
`deleted` → Withdrawn; decisions `pending` → Awaiting review, `accepted`, `rejected`. A Risk Nucleus
"rule" is one regulation record; the rule list is the flat view of the same records as the library.

## 5. Code map

```
src/app.routes.ts                                   auth, shell layout + authGuard, regulatory, configurations, user-settings, notfound
src/app.config.ts                                   interceptors: globalinterceptor, tokenRefresh, configAudit, crawlerIdentity, localMock
src/app/core/interceptors/local-mock.interceptor.ts /api/* answered in the browser (identity, menu)
src/app/core/interceptors/crawler-identity.interceptor.ts
                                                    X-Request-ID, X-User-ID, X-User-Roles, X-Use-Case, X-Client-App on /crawlerapi calls
src/app/layout/components/app.layout.ts, app.topbar.ts, app.menu.ts
                                                    shell; popup/bell components and the hard-coded Home group removed
src/app/features/regulatory-library/
  regulatory-library.routes.ts                      mounted at /regulatory; lazy routes with data.breadcrumb
  models/regulatory.model.ts                        API response shapes, field names exactly as the API returns them
  services/crawler-api.service.ts                   one method per endpoint, readonly baseUrl = '/crawlerapi'
  services/library-tree.service.ts                  tree nodes (ids "C<categoryId>" / "R<regulationId>"), loaded per level, cached per session; classify() sorts a folder into folders and documents
  services/sync-scope.service.ts                    localStorage key uc02.sync-scope.v1 (country, regulators, schedule, savedAt, lastTest)
  components/document-viewer/                       DOMParser sanitiser + srcdoc iframe, sandbox="" and a no-network CSP
  components/library-tree/                          PrimeNG p-tree over LibraryNode, one country, lazy, folders and documents
  pages/library | regulation | rules | updates | sync
  utils/display.ts                                  labels, severities, date/number formatting
  utils/text-diff.ts                                LCS line diff, MAX_LINES 3000, reports truncation
```

Shell feature folders kept only because the layout imports them: `configuration`,
`dynamicfieldsform`, `workflow`, `rcsa`, `actionplan`, `qna`, `incidentmanagementandlossdata`.
Do not add routes to them and do not delete them without re-checking the layout's imports.

Conventions to keep (they are the UC-108 ones):
- Angular 19 standalone components, signals, PrimeNG 19 (Aura), Tailwind; `@/*` maps to `src/app/*`.
- One `@Injectable({ providedIn: 'root' })` service per API with `readonly baseUrl`; models in `models/*.model.ts`; lazy routes with `data: { breadcrumb }`.
- Templates that index a `Record<...>` with a `p-table` row variable need a typed method (for example `changeLabel(type)`), otherwise the strict template check fails with NG3.
- Avoid optional chaining on values the template already knows are non-null (NG8107 warnings).

## 6. Backend facts the front end relies on

- No authentication on the API; CORS allows every origin. The identity interceptor sends the five
  headers so a gateway can take over later; the API ignores them today.
- Regulator registry (`REGULATOR_REGISTRY` in `apis/pipeline_api.py`): key → job, display name,
  status `active` / `blocked` / `unwired`. Only active ones can be triggered.
- Monitor state is in memory in the API process; `GET /trigger/regulators/status` returns it. A
  restart forgets running jobs.
- Runs and changes come from `storage/run_store.py` (tables `run_results`, `run_changes`). Run
  states and alert levels are shown with `runStateLabel` / `alertSeverity` in `utils/display.ts`.
- Decisions: `POST /runs/{id}/changes/{change}/decision` and the bulk
  `POST /runs/{id}/decisions` take `{ decision, reviewed_by, note }` (bulk adds `change_ids`).
  Accepting publishes the change into the library; rejecting an amendment restores the previous
  stored version.
- `GET /metrics` gives `pending_review` counts per change type and in-process request metrics.
- Categories: roots are countries, children regulators, then category folders. Regulations hang
  off category ids; `category_info` on a regulation gives the path.
- Scheduled jobs are read-only through `GET /scheduler/jobs`; the real schedule is
  `config/scheduler.yml` in the backend repository.

## 7. Decisions already taken (do not reopen)

- UC-02 screens only: Compliance Library, Compliance Rule List, Regulatory Update Queue, Sync
  Configuration. Requirement and activity lists, gap analysis, Policy & Procedure and all LLM
  analysers are UC-15 and stay out.
- Queue stages are the API's own decisions (pending / accepted / rejected). The platform's
  "Ready to publish" stage has no UC-02 equivalent; accepting is publishing.
- Baseline import, Rewind and Restore are platform demo tools and are excluded.
- Scope and schedule live in browser storage because the API has no endpoint for them. The
  schedule the crawler actually runs is the backend's scheduler configuration, shown read-only.
- Target is the local API only; no gateway, no platform services.
- Stored documents are never rendered live: everything goes through the sanitiser and the sandboxed
  frame in `components/document-viewer/`.

## 8. Next steps, in order

1. Start the API and `npm start`, open `/regulatory/library`, and walk: library tree → regulation
   detail (document, versions, compare, status save) → rule list (filters, paging) → sync
   configuration (health test, scope save; "Sync now" only on one small active regulator and only
   with the user's agreement, since it crawls a live site) → update queue (select a run, filters,
   both views, bulk decision) → change review (diff, decide, next pending). Fix every field or
   shape mismatch found; the models were written from the API code, so some response shapes may
   differ.
2. Fix the login landing route (section 3) if the login page is wanted at all.
3. Add specs for `crawler-api.service.ts`, `text-diff.ts`, the sanitiser in
   `document-viewer.component.ts`, and `sync-scope.service.ts`.
4. Backend gaps worth raising (not front-end work): an endpoint for client scope and schedule, text
   search on `/regulations`, a trigger source (manual / scheduled) on runs, authentication.
5. Hand the repository to the user for the first commit. Suggested message: "UC-02 standalone
   front end: shell, regulatory library module, local proxy".

## 9. Working rules from the user

- The user does every commit and push. Never commit, never push.
- Do not run crawlers or trigger live regulator syncs unasked; "Sync now" hits real sites.
- No secrets, hostnames, IPs or credentials in source or docs; `.env` and `*.bak` are never
  committed.
- Everything stays on the local database copy; the dev server is unreachable from this machine.
- Do not add UC-15 or LLM features to this front end.
- Keep documents official in tone, not first person, and brief.

## 10. Verification commands

```
cd D:\AI\UC02\Latest\compliance-suite-frontend
npm run build                                   # must pass; budget warnings are expected
grep -ri "uc108\|uc-108\|policyapi" src --include=*.ts --include=*.html   # must return nothing
git status --short                              # everything untracked until the user commits
```
