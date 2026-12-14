# Changelog

## 0.6.1 (2026-12-09)

- The UC-15 module merged into main (`feature/uc-15-integration`).
- The dev proxy sends every prefix through the suite gateway on 8080 instead of straight to the
  services, so development sees the gateway's permission, route and rate-limit decisions
  (docs/04, docs/11).
- Three fixes for the gateway's rules (docs/11 section 6): the Compliance Library landing no
  longer makes one count call per regulator (the gateway allows 60 crawler calls a minute per
  sign-in); the Overview and Update Queue sum pending-review counts from `GET /runs` instead of
  the admin-only `GET /metrics`; Service Health probes the crawler through `/crawlerapi/metrics`
  and says when the gateway has no health route for the policy API.
- A page refresh no longer sometimes lands on the login page while signed in. The first
  navigation ran alongside the profile restore, so a guard could read "no profile" before the
  answer arrived; the guards now wait on `AuthService.whenRestored()`. The gateway's extra hop
  made the race visible.
- The Add regulation button is gone from the Compliance Rule List; the library landing and
  Library Details keep theirs.
- Add regulation (Compliance Library) and Library tree (Compliance Rule List) are primary
  (green) buttons.
- The Sync page's schedule reaches the crawler (UC-2 CHG-034). Save settings calls
  `PUT /scheduler/jobs/{job}` once per ticked regulator's job: Daily and Weekly set when the job
  runs, Manual only switches it off; the crawler's schedule table underneath reloads and marks jobs
  set from the page. The gateway needs one rule line for the route (`UC2.SYNC:EDIT`); until then
  the toast says the crawler refused the jobs. The page text no longer says "stored for later".
- The Overview's Open findings tile reads the policy module: the sum of findings to fix over the
  latest check of each regulation, the same number as the Compliance Checks page's To fix tile,
  with the P1 count in the caption; it opens Compliance Checks. Shown to accounts with
  `UC108.POLICY:VIEW`; others keep the placeholder. It had been a placeholder since the policy
  module was ported.
- The avatar menu's Settings entry and the empty User Settings page behind it are gone; theme
  and layout are behind the palette icon as before.
- The top-bar search box and its small-screen twin in the breadcrumb are gone: neither was
  wired to anything. They come back when a suite-wide search exists on a backend.
- Open record, Add regulation and Back to the library are green (primary) on every library
  screen, not only on the landing page.
- Library tree: a folder that is loading shows a spinner where its arrow is (the arrow used to
  vanish until the children arrived), and a click on a folder's name opens and closes it like
  its arrow does; the folder stays selected.
- Compliance Rule List: choosing a country narrows the regulator filter to that country's
  regulators (its regulator folders in the tree, one child-folders call, cached); a ticked
  regulator outside the country is dropped. Clearing the country shows every regulator again.
- Compliance Rule List: search, the published-date range and the column sort are sent to
  `GET /regulations` (`q`, `published_from`, `published_to`, `sort`, `order`) and applied by
  the API across every matching regulation before paging, instead of to the page in hand.
  Typing re-queries after a short pause; a header click re-queries. Needs the library API
  change CHG-036 (branch `feature/chg-036-regulations-list-query`); an older API ignores the parameters and
  the page then shows the unfiltered page.
- Regulatory Update Queue: the sync selector has an "All syncs" entry (the default when anything
  awaits review) that shows the changes of every sync with pending work, newest ten, one call
  per sync; Accept and Reject selected then decide per sync. A sync's changes are loaded page
  by page (500 at a time) instead of its first 500 only, so the search and the regulator,
  change-type and stage filters act on the whole sync. Rejected is red.
- Change review: a row held by the injection guard (CHG-008) shows why, from
  `GET /regulations/{id}/review`: the reasons in plain words, each hit with the text around it,
  the guard mode and time. The route has no gateway rule yet; until it does the block says so
  instead of toasting. The rejected icon is red. The update queue's last-sync strip shows a
  failed run's error text.
- Sync Configuration: Test connection probes `GET /regulations?limit=1` instead of `/health`,
  which the gateway keeps on the internal network; the answer proves the gateway, the API and
  its database with a code every library reader holds, and reports the stored total.
- Wording caught up with the gateway and CHG-034: the Sync page's connection line names the gateway
  and says it adds the identity headers; Regulator Monitoring points to Sync Configuration under
  Regulatory Update Review; Application Settings says the schedule is saved on the crawler API
  and names the suite gateway in place of a reverse proxy; its Regulatory Library badge is
  Editable now that the schedule is saved on the API. Users and Roles: the search icon no
  longer sits on the placeholder text (the icon-field the other search boxes use).
- Users and Roles: New user, Edit, Roles, Set password and Activate/Deactivate are shown only to
  an account holding SUITE.USERS:EDIT, the code the identity service asks for on those routes.
  Service Health: a schedule set from Sync Configuration (CHG-034) is marked as such.
- The placeholder page component is removed; nothing has routed to it since the Overview and the
  admin pages replaced the placeholders on 2026-12-03.
- Green primaries on the admin pages too: the four Open buttons on Application Settings, and
  Auto-refresh on Service Health (filled while on, outlined while off; the grey toggle is gone).
- Library Details and the library tree read CHG-032's `has_children` and `kind` on each category
  instead of probing every document holder with its own children call, and do not ask a childless
  holder for sub-folders when reading its record. A 27-document folder page went from about 60
  crawler calls to 24, inside the gateway's burst of 30; a tree expansion of the same folder is two
  calls. Against an API older than CHG-032 the probes still run.
- Sync Configuration saves the scope on the crawler API (CHG-038, `PUT /sync/scope`) before the
  schedules, loads it from `GET /sync/scope` for everyone, and shows who saved it and when; a job
  the scope leaves out is marked "out of scope" in the schedule table. Until the gateway has the
  rules the page says it is showing this browser's copy. Application Settings says so.
- The date and number formatters live once, in `shared/utils/format.ts`; the regulatory library
  and analysis display helpers re-export them, so every page keeps its imports and its output.
- Overview's "Updates to review" and the Update Queue's counts read the `pending` block
  `GET /runs` carries since CHG-037: every run the listing matches, not the newest 100. An API
  copy without the block is summed page-wise as before.
- Every write button is shown only to an account whose permission list holds the code the gateway
  asks for on that route, the way the analysis module already did: Add regulation (and its route),
  Edit and version status, Accept and Reject (single and selected), Run now, Sync now and Save
  settings; in the policy module scoring Save, Reset and Recalculate, saved-mapping Save and Delete,
  report template Upload, Use and Go back, inbox Look now and Dismiss; the instruction flags read
  the audit trail only with `UC108.AUDIT:VIEW`. The Sync page's crawler schedule table needs
  `UC2.SCHEDULER:VIEW`. A short note replaces the buttons where one is useful. Six codes joined
  `PERMISSIONS` for this (`UC2.REGULATION:ADD`, `UC108.SCORING:EDIT`, `UC108.MAPPING:EDIT`,
  `UC108.TEMPLATE:EDIT`, `UC108.INBOX:EDIT`, `UC108.AUDIT:VIEW`). Signed in as the seeded officer
  or administrator, no screen makes a call the gateway refuses.
- Two pages no longer ask the gateway for what the signed-in account cannot have, so the officer
  sees no "No access" toast: Regulator Monitoring's Jobs tab needs `UC2.SCHEDULER:VIEW` and says
  so without it; Policy Configuration's Models, Organisation, Reviews and alerts and Document
  types tabs need `SUITE.SETTINGS:EDIT` and say so without it, opening on Severity and priority
  instead. Severity and priority and the report template stay readable (`UC108.SCORING:VIEW`,
  `UC108.TEMPLATE:VIEW`).
- The topbar's Upcoming Deadlines (no action behind it) and Dashboards (a second way to the
  home route) buttons are gone.
- Versions on the regulation page and in Library Details are one interface in the Versions
  tab, shaped after the policy module's document page: a strip of version cards (Latest, Active,
  Earlier, lines changed against the version before); a card opens that version to read as
  stored. One Compare versions button puts two versions side by side, older left and newer
  right, aligned line by line: taken out in red, put in in green, modified in yellow with the
  changed words marked; unchanged stretches folded unless Whole text is on; previous and next
  change; earlier and later pair through the history; any pair from the column dropdowns.
  Versions are numbered 1..N; the database id is a tooltip. The two dropdowns and the raw line
  comparison are gone.
- The error toast shows the backend's message. The handler assumed an RFC 7807 body and read
  `Error undefined: undefined` from UC-2's `{"detail"}`, the 422 detail list and UC-15's
  `{"error"}`; it now reads those shapes first, then ProblemDetails, then the HTTP status line.
- The container's nginx allows the gateway's upload sizes: 25 MB on `/crawlerapi/`, 50 MB on
  `/policyapi/` (the 1 MB default refused larger uploads with a 413).
- The Compliance Rule List regulator filter sends the display name, which `GET /regulations`
  matches; the key found nothing for eleven regulators (Central Bank of Bahrain among them). A
  view saved with the old keys is translated when the list opens.
- Deployment decided: the suite gateway serves the built app from its `location /`, and the
  browser calls the four prefixes on that origin; the repository's own nginx and Dockerfile stay
  for standalone runs (docs/11 section 8, docs/04).
- Checked at 1280 x 720: the static side menu ends at 273 px and the page content starts at
  286 px on Analysis Queue and the Rule List, so the overlap reported in the review did not
  reproduce; nothing under `src/app/layout/` changed for it.

## 0.6.0 (2026-12-08)

- UC-15 Compliance Analysis connected (`docs/13-uc15-module.md`), through the suite gateway as
  `/uc15api` in the dev proxy, nginx and the Dockerfile.
- Analysis Queue: the person's analyses per regulation with earlier versions, progress, review
  counts from the list, cancel, archive and restore, quiet polling and end-of-analysis notices.
- New Analysis: from the library (a regulator, then its regulations 50 at a time; one record by
  `?regulation=`) or from PDF and Word files; the earlier version sent automatically; every start
  option; size limits checked before sending; the model picker when UC-15 offers a shortlist.
- Analysis detail: summary tiles and the AI notice, Requirements, Activities, Flags and Sections
  tabs, a requirement side panel with its source text, export to Excel, CSV or JSON.
- Requirement Register and Activity Register across regulations: server-side paging and filters,
  side panel, export under the filters.
- Elsewhere: a "Requirements to review" tile on the Overview, an Analyse button and a Requirements
  tab on Regulation detail, the Requirements tab on Library Details, a UC-15 card on Service Health; UC-15 permission codes and menu rows.

## 0.5.1 (2026-12-03)

- Compliance Rule List: CSV export of the ticked rows or the page, row checkboxes with a
  selection bar, sorting on every column, a published-date range filter, and Save view / Reset
  view kept in the browser. Sort, dates and search act on the loaded page, as the note under
  the filters says; the server-side parameters are listed in `docs/08-uc2-complete.md`.

## 0.5.0 (2026-12-03)

- Clean-up before the first push: unused template images, demo styles, the export button,
  the Karma test scaffolding and nine npm packages nothing imports removed; the legacy
  status route dropped from the crawler API service; comments neutralised; Prettier run
  over every source file outside the layout folder.
- Folder, project name and build output renamed to `compliance-suite-frontend`.
- Users and Roles page against the identity service's admin routes: list, search, new user,
  edit, unlock, roles, password, deactivate and activate; read-only roles tab. Application
  Settings page: where each module keeps its settings. `docs/10-admin.md`.
- UC-108 policy module ported from the UC-108 front end into `features/policy/` (home, library,
  upload, document, regulation and policy checks, findings, ask, configuration). Mounted at
  `/policy`, check bell and pop-ups in a shell component, menu rows for Policy Home and Policy
  Configuration. `docs/09-uc108-port.md`.

## 0.4.1 (2026-12-03)

- Compliance Library reshaped: country cards with a tile per regulator (stored total, crawler
  mark); a round refresh button that re-reads the list.
- Library Details page (`/regulatory/library/browse/:categoryId`): the country's tree on the
  left, folder tiles and a document table on the right, a document opened in place with
  previous/next, Open record, Content and Requirements tabs, Details and Source cards.
  `components/library-tree/` rebuilt for one country with folder/document sorting.
- In-place record: Version mark, Versions tab with the newest version diffed against the
  previous one, Files line; a document card with an Open document link for records that
  hold no text (PDF publications).
- Overview page built: library and sync tiles, the three-step flow card, recent syncs and
  totals by country; analysis and policy tiles inert until those modules are connected.

## 0.4.0 (2026-12-02)

UC-02 complete: every function the crawler API offers the front end (`docs/08-uc2-complete.md`).

- Regulator Monitoring page: alerts, staleness, monitor jobs with Run now, legacy pipeline status.
- Add regulation page: typed-in record or PDF/Word upload (analysis skipped), filed in a folder.
- Regulation detail: Edit dialog (`PUT /regulations/{id}`), active version shown, versions set
  active or inactive. The legacy status-only editor is gone.
- Service Health page: identity, crawler and policy API probes, crawler counters, scheduler.
- Decision: nothing inside a screen is hidden by permission until the roles are confirmed.

## 0.3.1 (2026-12-02)

- Favicon replaced: the browser tab showed the Risk Nucleus icon; now the Compliance Suite mark.
- Login page: form and footer centred in the right-hand pane (`docs/06-brand.md`).

## 0.3.0 (2026-12-01)

Sign-in through the compliance suite's identity service (`docs/07-gateway-sign-in.md`).

- `AuthService` against `/auth`: login, profile on app start, one shared refresh, logout. The
  sign-in is the service's HttpOnly cookies; the app stores nothing about the user.
- Access by permission code from the profile, not by role name: `PERMISSIONS` constant,
  `permissionGuard` on every layout child route, menu entries carry a permission, home page is the
  first entry the user may open.
- Session interceptor: refresh and retry once on `401`, message and profile reload on `403`.
- Login page moved to `/login`; neutral failure message; `returnUrl` honoured.
- Identity headers interceptor, local user list, SHA-256 helper and role guard removed.
- Proxy, nginx and Dockerfile: `/auth` to the identity service (8090); policy API on 8108.

## 0.2.1 (2026-11-30)

- Risk Nucleus logo and wordmark replaced by a neutral Compliance Suite mark and name
  (`public/images/brand-mark-*.png`, `brand-name-*.png`) in the sidebar, the login page and the
  not-found page. The sidebar change is image paths only (`docs/06-brand.md`).

## 0.2.0 (2026-11-27)

Standalone shell (phase 0 of `handoff/standalone-plan.md`). Documented step by step in `docs/`.

- Removed the System X2 platform modules (configuration, dynamic fields, workflow, rcsa, action
  plan, qna, incident and loss), the platform login flow (encryption, tenant, token refresh), the
  mock interceptor and the platform-only guards and services.
- Own sign-in: `LocalAuthService` against `public/config/users.json` (SHA-256 password hashes),
  session in `sessionStorage`, auth, guest and role guards.
- Menu in code (`core/config/menu.ts`) with roles per entry; `MenuService` filters it.
- Two interceptors left: error toast and identity headers on `/crawlerapi` and `/policyapi`.
- Proxy, nginx and Dockerfile carry both backends (crawler API 8000, policy API 8001).
- Routes and placeholder pages for Overview, Compliance Analysis, Policy and Procedure and
  Administration, so every menu entry opens a page.
- Project renamed to `standalone-system-frontend`.

## 0.1.0 (2026-11-26)

- Baseline: copy of the UC-108 front end shell (Angular 19, PrimeNG 19) with the platform
  feature modules removed except those the layout depends on.
- New module `features/regulatory-library`: Compliance Library tree, regulation detail with
  version comparison and isolated document viewer, Compliance Rule List, Regulatory Update Queue
  with bulk decisions, change review, Sync Configuration with Sync now and history.
- `/crawlerapi` proxy to the UC-02 crawler API (proxy.conf.json, nginx.conf), identity header
  interceptor, mock menu reduced to the UC-02 screens.
