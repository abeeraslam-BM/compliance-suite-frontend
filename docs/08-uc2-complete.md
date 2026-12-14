# 08. UC-02 complete: every function of the crawler API that belongs to the front end

Date: 2026-12-02. Goal: phase 1 of `handoff/standalone-plan.md`. Every screen is built with every
function it can have. Since 2026-12-10 every write button is shown only to an account whose
permission list holds the code the gateway asks for on that route (`hasPermission(PERMISSIONS.x)`):
Add regulation (`UC2.REGULATION:ADD`, also the `library/new` route), Edit and the version status
(`UC2.REGULATION:EDIT`), Accept and Reject (`UC2.CHANGE:APPROVE`), Run now, Sync now and Save
settings (`UC2.SYNC:EDIT`). Reads that need an administrator's code are skipped with a note instead
of being refused: the Monitoring Jobs tab and the Sync page's crawler schedule (`UC2.SCHEDULER:VIEW`).
Which role holds the write codes is the identity service's seed, not this front end's.

## New and changed screens

| Screen | Route | Backend routes | What it does |
|---|---|---|---|
| Regulator Monitoring (new) | `/regulatory/monitoring` | `GET /alerts`, `GET /monitoring/staleness`, `GET /trigger/monitor`, `GET /scheduler/jobs`, `GET /status/full`, `POST /trigger/monitor/{job}`, `GET /trigger/monitor/{job}` | Four tiles and four tabs: alerts raised by the run checks (level filter), regulators whose newest record is older than their limit, every monitor job with its schedule, last run and state plus **Run now** (polls every 10 s until the job ends), and the legacy full-pipeline status |
| Add regulation (new) | `/regulatory/library/new` | `POST /regulations/add`, `POST /upload-regulation`, `GET /categories/roots`, `GET /categories/children/{id}`, `GET /trigger/regulators` | Two tabs. *Type in*: the record's fields, the folder chosen through country, regulator folder and category, the document text or HTML. *Upload file*: a PDF or Word file up to 25 MB; the API reads the text and takes the title and dates from it; the analysis is always skipped (`skip_analysis=true`), since analysis belongs to UC-15 |
| Regulation detail (changed; versions reshaped 2026-12-09) | `/regulatory/library/:id` | `PUT /regulations/{id}`, `GET /regulation/{id}/versions/active`, `PATCH /regulation/{id}/versions/{version}/status` | **Edit** opens a dialog for the record's fields; only the fields changed are sent. The Versions tab is the one place for versions (`components/version-history`). A strip of version cards oldest to newest (Latest / Active / Earlier and the lines changed against the version before); a card opens that version to read, as stored with its headings and bold, with **Make this the active version** / **Set inactive** beside it. One button, **Compare versions**, puts two versions side by side, the older on the left and the newer on the right, aligned line by line: a line taken out is red on the left with an empty slot on the right, a line put in is green on the right, a modified line is yellow on both sides with the changed words marked (word by word in `utils/version-compare.ts`; a rewritten paragraph counts as out and in, and zero-width marks are ignored). Unchanged stretches fold into "N unchanged lines" rows unless **Whole text** is on; previous and next step through the changes; earlier pair / later pair walk the history (Version 1 to 2, 2 to 3, ...) and each column has a dropdown for any pair. It opens on the most recent pair whose text differs. Versions are numbered 1..N for people; the database id is a tooltip (`utils/versions.ts`). The Document tab shows the record's own document, unchanged. The legacy status-only editor (`POST /update-status/regulations`, not exposed by the gateway) is gone |
| Compliance Library (reshaped 2026-12-03) | `/regulatory/library` | `GET /regulations?limit=1` (country totals), `GET /trigger/regulators` (crawler mark) | One card per country with its stored total, a tile per regulator with a cloud mark when the crawler keeps it up to date. A tile opens Library Details. **Add regulation** and a round refresh button in the header; refresh drops the cache and re-reads |
| Library Details (new 2026-12-03) | `/regulatory/library/browse/:categoryId` | `GET /categories/children/{id}`, `GET /regulations/by-category/{id}`, `GET /categories/subtree/{id}?include_descendants=false`, `GET /regulation/{id}` | The country's tree on the left; on the right the folder's sub-folders as tiles and its documents as a table (reference, title and snippet, issued, crawler mark). A document opens in place with previous/next through the folder, **Open record**, a "Version N" mark, a Content tab (sandboxed viewer, or the document card for a PDF), a Requirements tab that points to UC-15, a Versions tab (the same version interface as the record page, from `GET /regulation/{id}/versions?include_details=true`, without Set active; a link opens the record for that), and Details and Source cards with a Files line read from the document link. Every folder is a deep link |
| Compliance Rule List (changed 2026-12-03, Add regulation removed 2026-12-09, regulator filter sends the display name 2026-12-10) | `/regulatory/rules` | `GET /regulations` (unchanged) | The regulator filter sends the regulator's display name, which is what the API matches; a view saved with the old keys is translated when the list opens. **Export** writes the ticked rows, or the page as shown, to a CSV (UTF-8 with a byte-order mark, so Excel opens it). A checkbox per row and in the header; ticks are kept across pages and a bar shows the count with Export selected and Clear selection. Every column sorts; a **Published between** range filter sits beside the regulator filter. **Save view** keeps country, regulators, search, date range, sort and page size in the browser and the list opens with them next time; **Reset view** drops them. Search, dates and sort work on the page already loaded, and the note under the filters says so |
| Overview (new 2026-12-03, replaces the placeholder) | `/overview` | `GET /regulations?limit=1`, `GET /runs?limit=100` (the `pending` block over every run since CHG-037 on 2026-12-14, before that the page's runs summed; the timeline shows the newest six) | Tiles: regulations in library (with the country list), updates to review (pending-review counts), and two inert tiles for Compliance Analysis and Policy Compliance until those modules are connected. The three-step flow card (detect and publish, extract requirements, check policies) links to the Update Queue, the Analysis Queue and Compliance Checks. Recent activity lists the last six syncs with their counts and state; Library by country lists the stored totals |
| Service Health (new, replaces the placeholder) | `/admin/health` | `GET /auth/health`, `GET /crawlerapi/metrics` (the probe since 2026-12-09), `GET /policyapi/health` (404 through the gateway until it gets a route), `GET /metrics`, `GET /scheduler/jobs` | One card per service with status, detail, response time and HTTP code; the crawler's request counters by route, job history, pending-review counts and database row counts; the crawler's own schedule. Refresh and a 30-second auto-refresh |

Files: `src/app/features/regulatory-library/pages/monitoring/`, `pages/regulation/regulation-form.component.*`,
`pages/regulation/regulation-detail.component.*` (edited), `src/app/features/admin/health/`,
`src/app/features/admin/services/suite-health.service.ts`. The model (`models/regulatory.model.ts`)
and the API service (`services/crawler-api.service.ts`) gained the types and methods for the routes
above; `utils/display.ts` gained `toIsoDate()` and `apiErrorText()`. Menu: "Regulator Monitoring"
under Regulatory Update Review. Routes: `library/new` sits before `library/:id`.

## Decisions

- **What is a folder and what is a document.** The crawler files each document in a category
  of its own (type "R", one regulation attached), but it also stores a section's landing page
  on the section category itself, which then has sub-folders too. Library Details therefore
  sorts a folder's children as: type "F" is a folder; type "R" with sub-folders or with more
  than one record attached is a folder (its own page is listed inside it); type "R" with one
  record and no sub-folders is a document. The check costs one children call per type "R"
  child, capped at 60 per folder; beyond the cap a child is taken as a document. Counts in the
  tree and tiles are not shown at that level because the categories endpoints count direct
  attachments only.
- **A record with no stored text shows a document card.** Many regulators publish a PDF, and
  the crawler stores only its link for those (Jordan: every record, text length 0). The viewer
  (`components/document-viewer/`) shows "This regulation is published as a document" with an
  Open document link to `document_url` whenever there is no HTML or text; both the in-place
  pane and the full record page use it.
- **Status is not in the folder table.** `GET /regulations/by-category/{id}` returns no
  `status` column; the status shows once a document is opened (`GET /regulation/{id}`).
- **No Related, Superseded, Comments, Mailbox or Reqs.** The crawler API has nothing behind
  them; they are UC-15 and UC-108 matters and are left off the screen rather than shown empty.

- **Upload never runs the requirement analysis.** `POST /upload-regulation` can run the
  four-stage LLM analysis after storing the record; the front end always sends
  `skip_analysis=true`. The route's metadata step (title and dates read from the document text)
  is an LLM call of its own and is not skipped; without a model key it falls back to the file
  name as title and empty dates. The Type in tab makes no LLM call at all. UC-02 crawls, stores
  and prepares; analysis is UC-15 and starts from its own screens.
- **`/schedule` is not used.** It writes the legacy in-API pipeline schedule, which runs the full
  pipeline for SBP, SECP and SAMA only. Since 2026-12-14 the Sync page's schedule goes to the
  crawler through `PUT /scheduler/jobs/{job}` (UC-2 CHG-034), one call per ticked regulator's
  monitor job: daily, weekly or off; `GET /scheduler/jobs` shows the result with `source: app`.
  Before that it was a saved preference in the browser.
- **Health probes bypass the interceptors.** `SuiteHealthService` uses `HttpClient` over
  `HttpBackend`, so an unreachable service shows a grey "Unreachable" card instead of an error
  toast every 30 seconds under auto-refresh. The three health routes need no sign-in. Metrics and
  scheduler go through the normal client.
- **Run now is wired, not exercised.** No crawl was started while building or checking this step.

- **Sort, date range and search on the rule list are page-level.** `GET /regulations` orders by
  capture date and takes no sort, date or search parameter, so those three controls act on the
  rows already loaded (the page size can be raised to 100). The note under the filters says
  how many of the page's rows are shown. Server-side versions are in the list below.
- **Export is CSV, not Excel.** Excel opens the file directly; a true .xlsx would need a package
  the project does not have, which is a decision to take with the team.
- **The saved view lives in the browser.** Like the sync scope, there is no user-settings route
  to keep it on the server.

## Backend points to raise (UC-2 repository)

- `GET /regulations` gains `q`, `published_from`/`published_to`, `sort` and `order` on the
  library API's CHG-036 (branch `feature/chg-036-regulations-list-query`, 2026-12-14); the rule list sends them
  and its search, date range and sort now act on the whole library. Until that branch is on
  the host, the API ignores the parameters and the page shows an unfiltered page. A status
  filter is still open.
- `POST /regulations/add` and `POST /upload-regulation` upper-case `regulator`, while crawled rows
  keep the display name as written (`Saudi Arabian Monetary Authority (SAMA)`). A hand-added
  record is stored as `SAUDI ARABIAN MONETARY AUTHORITY (SAMA)` and may not group with the
  crawled rows. The form says so under the field.
- `PUT /regulations/{id}` ignores `null`, so a date or year cannot be cleared; a text field can be
  emptied with `""`. The dialog says so.
- `PATCH .../versions/{v}/status` changes that one row only; several versions can be active at
  once. The confirmation text says so.
- `/scheduler/jobs` lists `monitor_qcb` and `monitor_qfcl`, which `/trigger/monitor` does not
  know. They show as "not in API" with Run now disabled.
- `GET /categories/subtree/{id}?include_descendants=true` fails with HTTP 500 for the Kingdom of
  Saudi Arabia and Bahrain roots (one SQL parameter per category id, more than the ODBC driver
  accepts; the same limit `_attach_regulation_counts` already works around). The front end
  only calls it with `include_descendants=false`, one category at a time.
- `GET /regulations` has no status filter, so every total on the library landing counts
  rejected and withdrawn rows too.
- `/alerts` names regulators by display name; `/runs` uses registry keys. The Monitoring page
  resolves both.
- The crawler API's own `/health` and `/update-status/*` are not exposed by the suite gateway;
  `/metrics` and `/scheduler/jobs` are admin-only there. See `handoff/gateway-integration-plan.md`.
  Since 2026-12-09 (every prefix through the gateway) Service Health probes `/metrics` instead of
  `/health`, and the Overview and Update Queue read pending counts from `GET /runs` (its
  `pending` block over every run since CHG-037; the page summed before). Since
  2026-12-14 the Sync page's Test connection probes `GET /regulations?limit=1`, which every
  library reader may call; it had still used `/health` and always reported no answer.
- The gateway's limit of 60 calls a minute per sign-in (burst 30) stays. Since 2026-12-14 the
  tree service uses CHG-032's `has_children` and `kind` instead of probing each holder, so a folder
  page of 27 documents costs 24 calls (15 of them one record read per visible row) and a tree
  expansion two. Reading a folder's records in one call would need a UC-2 route parameter.
- `GET/PUT/DELETE /sync/scope` (CHG-038, 2026-12-14): the installation's scope. The Sync page
  reads and writes it; until the gateway lists the routes (GET under UC2.LIBRARY:VIEW, PUT and
  DELETE under UC2.SYNC:EDIT) the page falls back to its browser copy and says so.
- `GET /regulations/{id}/review` (the injection-guard record, CHG-008) is not in the gateway's
  route file. Since 2026-12-14 the review page reads it for a held row and shows the reasons,
  the hits with their context, the guard mode and time; while the rule is missing the block says
  the gateway does not expose the route yet, with no toast. Ask the gateway owner to add it
  under `UC2.LIBRARY:VIEW`.
- `GET /regulations?regulator=` resolves a bare key only when the stored name carries it in
  brackets; `CBB` finds nothing while "Central Bank of Bahrain" finds 34,859 rows (eleven keys
  are like this, found by the UC-15 developer on 2026-12-08). The Rule List sends the display name
  since 2026-12-10; the lasting fix is in `utils/countries.py`.
- No route lists the regulators actually stored (`SELECT DISTINCT regulator`); records filed under
  names missing from `/trigger/regulators`, mainly Qatar Financial Centre Legislation (8,034
  rows), are reachable only without a regulator filter.
- The API starts its scheduler thread at start-up with no switch to turn it off, so a developer's
  copy run against the shared database could crawl and write. A setting to disable it is needed
  before the gateway's start scripts and the Docker setup can run UC-2.

## Check

Crawler API on 8000, identity service on 8090, `npm start`, sign in with an account that holds
both roles.

1. Regulatory Update Review, Regulator Monitoring: the tiles show counts; the Alerts tab lists the
   run with the `run_untrusted` warning; Staleness lists regulators sorted by days since; Jobs lists
   every monitor job with schedule, next run and a Run now button; Pipeline status shows SBP, SECP
   and SAMA.
2. Compliance Library, Add regulation: the Type in tab refuses to submit without title and
   regulator; the folder cascade fills from the library; submitting a title that already exists for
   that regulator shows the duplicate message with a link to the existing record. Upload file: a
   file over 25 MB or of another type is refused before sending.
3. Open any regulation, Edit: change the reference number, save; the header shows the new value and
   the toast names the record. Versions tab: "Active version" line; Set inactive asks for
   confirmation.
4. Administration, Service Health: three cards (the policy API shows Unreachable while it is not
   running), the counters, the scheduler; Auto-refresh on and the "last checked" time moves every
   30 seconds without any toast.
5. Compliance Rule List: click Title, the page re-sorts with no request to the API; tick two
   rows, Export selected downloads a CSV with three lines; a Published between range in the
   current month shows the empty message; Save view, reload, the sort and page size are
   back; Reset view returns to the defaults.