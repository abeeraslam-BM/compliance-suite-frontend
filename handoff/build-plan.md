# Compliance Suite front end: two-week build plan

Status date: 2026-11-26. Two developers: A (owns the repository, knows Angular) and B (learning
Angular and the organisation's template). Backends stay as they are; only the uvicorn commands
change (UC-02 API on 8000, policy API on 8001). Look and feel is the System X2 shell: the Aura
preset, the layout service's primary colour and the existing layout components are not changed.

## Where it stands

| Area | State | Size |
|---|---|---|
| Shell (layout, topbar, menu, breadcrumbs, theme, login page) | copied from UC-108, builds | kept as is |
| Platform modules still in the tree (configuration, dynamic fields, workflow, rcsa, action plan, qna, incident and loss) | to remove | about 670 files |
| UC-02 module (library, regulation detail, rule list, update queue, change review, sync) | written, never run against the API | about 3 100 lines |
| UC-108 `policy-compliance` feature in the UC-108 front end | exists, same conventions, targets `/policyapi` | 28 components, about 9 900 lines |
| UC-15 screens (analysis queue, requirement and activity registers, regulation analysis) | nothing yet | new |
| Overview, Administration, login without System X2 | nothing yet | new |

## Two-week verdict

Not at all (Developer Implementation Guide): model selection or settings from the front end, cache
administration. Achievable: standalone shell with local login, the UC-02 module complete and tested against the
API, the UC-108 module ported and running against the policy API, the UC-15 analysis queue,
regulation analysis detail and read-only requirement and activity registers, and an Overview with
counts. Not in two weeks: gap analysis screens, add and edit forms for
requirements and activities (the API has no endpoints for them), a true activity feed on the
Overview, and unit tests beyond services and utilities.

## Ownership

One feature folder per person. Shared files (`src/app.routes.ts`, the menu model, the proxy and
nginx files) are owned by A; B asks for changes there in the pull request description.

| Developer | Folders |
|---|---|
| A | `core/`, `layout/`, `features/admin/`, `features/policy-compliance/`, `features/analysis/`, routes, menu, proxy, Docker |
| B | `features/regulatory-library/` additions, `features/overview/`, specs for `utils/` and services |

## Week 1

| Day | A | B |
|---|---|---|
| 1 | Remove platform modules and interceptors; local login (users from `assets/config/users.json`, session in sessionStorage); auth and role guards; menu model in code | Set up, run `npm start` against the API; read the learning path below; trace one screen end to end (rule list) |
| 2 | Administration: users and roles editor, application settings, health page for both APIs; Overview route shell | Walk every UC-02 screen against the live API and log mismatches; fix the simple ones |
| 3 | Start the `policy-compliance` port: copy folder, service base URLs, remove platform dependencies, routes and menu entries | Alerts screen (`/alerts`) in the UC-02 module: table with filters, same pattern as the rule list |
| 4 | Port continued: library, upload, document, checks hub | Regulator status and staleness screen (`/status/full`, `/monitoring/staleness`, `/trigger/monitor`) |
| 5 | Port continued: regulation checks, policy checks, ask, configuration; run against the policy API on 8001 | Regulation add and edit form (`/regulations/add`, `PUT /regulations/{id}`), upload (`/upload-regulation`) |

## Week 2

| Day | A | B |
|---|---|---|
| 6 | UC-15: analysis queue (runs with analysis status, start analysis, batch progress) | Version activation on the regulation detail (`PATCH .../versions/{id}/status`) |
| 7 | UC-15: regulation analysis detail (requirements with nested activities, analysis versions, executive summary) | Requirement register: read-only table built from per-regulation requirement calls, filters and export to CSV |
| 8 | UC-15: accept flow for suggested requirements as far as the API allows; identity headers on both proxies | Activity register, same pattern |
| 9 | Overview counts and policy coverage from the three APIs; nginx with two upstreams on the unprivileged image; CI pipeline (build, lint, audit, secret scan, image scan) | Specs for `text-diff`, `display`, `sync-scope.service`, `crawler-api.service` |
| 10 | Integration day: both walk every screen against both APIs, fix, update README, CHANGELOG and this folder | same |

## Working agreement

- Branch per task, pull request into `main`, the other person reviews before merge. The owner of
  the repository merges.
- Definition of done for a screen: route and menu entry, loads from the real API, empty and error
  states shown, no console errors, builds with `ng build`, listed in the README table.
- No new third-party packages without agreement. PrimeNG and Tailwind cover every screen in the
  prototype.
- Colours, spacing and components come from the shell and PrimeNG. The prototype's palette is not
  copied; the System X2 primary colour applies.

## Learning path for B (days 1 and 2, then alongside the work)

Angular, in this order, each with the file in this repository that shows it:
1. Standalone components, templates and control flow: `pages/rules/rule-list.component.ts` and `.html`.
2. Signals, `computed`, inputs and outputs: `pages/updates/update-queue.component.ts`, `components/library-tree/`.
3. Services with `HttpClient` and RxJS basics (`subscribe`, `forkJoin`, `switchMap`, `timer`): `services/crawler-api.service.ts`, `pages/sync/sync-config.component.ts`.
4. Lazy routes and route data: `regulatory-library.routes.ts`, `src/app.routes.ts`.
5. Interceptors: `core/interceptors/crawler-identity.interceptor.ts`.
6. PrimeNG table, select, dialog, tabs, tree; Tailwind utility classes as used in the same pages.

Organisation standards to follow (the UC-108 conventions):
- Feature folder layout: `pages/`, `components/`, `models/`, `services/`, `utils/`, one `*.routes.ts`.
- One `@Injectable({ providedIn: 'root' })` service per API with `readonly baseUrl`; one method per endpoint; no HTTP calls in components.
- Models named and shaped exactly as the API returns them, in `models/*.model.ts`.
- Lazy routes with `data: { breadcrumb }`; the menu entry and breadcrumb use the same label.
- Labels users see live in `utils/display.ts`, not inline in templates.
- No `any` in new code; typed helper methods for template lookups.
- Prettier formatting (`npm run format`) before every pull request.
