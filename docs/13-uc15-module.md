# 13. UC-15 compliance analysis module

Date: 2026-12-08. Phase 2 of `handoff/standalone-plan.md`, built on branch
`feature/uc-15-integration` (commits `048a354` to `a3db45e`). It draws requirements and activities
from a regulation by AI, for a person to check, and keeps a register of them across regulations.
UC-15 is its own service (`uc-15-requirements-and-activities`, `api/app.py`), reached only through
the suite gateway as `/uc15api` (docs/11 §5). It is not the crawler API: the analysis endpoints
the older plan lists there are not used.

## Screens

| Menu entry | Route | Permission | What it does |
|---|---|---|---|
| Analysis Queue | `/analysis/queue` | `UC15.ANALYSIS:VIEW` | The person's own analyses, one row per regulation with its earlier versions; progress while running, needs-review count, cancel, archive and restore. Polls quietly; a notice when an analysis ends |
| New Analysis | `/analysis/new` | `UC15.ANALYSIS:ADD` | From the library (a regulator, then its regulations 50 at a time) or by upload (PDF, Word). The earlier version goes with it automatically. Options: title, regulator, reference, date, requirements only, analyse every section, part of the regulation, requirement types, and the models when UC-15 offers a choice |
| (from a row) | `/analysis/:jobId` | `UC15.ANALYSIS:VIEW` | One analysis: summary tiles, the AI notice with models and prompt versions, Requirements, Activities, Flags and Sections tabs, a side panel with the source text, Export (Excel, CSV, JSON) |
| Requirement Register | `/analysis/requirements` | `UC15.ANALYSIS:VIEW` | Every current requirement across analysed regulations, paged and filtered on the server, side panel, export under the filters |
| Activity Register | `/analysis/activities` | `UC15.ANALYSIS:VIEW` | The same for activities |

Outside the module:

- **Overview:** the "Requirements to review" tile, summed from the analyses list (one call).
- **Regulation detail** (`/regulatory/library/:id`): an **Analyse** button (opens New Analysis on that record) and a **Requirements** tab (the record's analyses and its register rows). **Library Details** (`/regulatory/library/browse/:categoryId`): the same Requirements tab on the record opened in place. Both need Abeer's agreement; see "Waiting on" below.
- **Service Health:** a UC-15 card (`GET /v1/health`, and `GET /v1/about` for administrators).

## Code

```
features/analysis/
  analysis.routes.ts              the five routes above, each with its breadcrumb and permission
  models/analysis.model.ts        shaped as UC-15 returns them
  services/uc15-api.service.ts    one method per /uc15api route
  pages/queue, new-analysis, detail, requirement-register, activity-register
  components/analyse-button       the Analyse button on Regulation detail
  components/regulation-analyses  the Requirements tab on Regulation detail and Library Details
  components/register-requirement-panel   the register's side panel
  utils/uc15-errors.ts            UC-15's and the gateway's error bodies as one line of text
  utils/start-limits.ts           the size limits checked before sending (below)
  utils/save-file.ts, analysis-display.ts
```

Permission codes are in `core/models/app-user.model.ts` (`uc15*`), menu rows in
`core/config/menu.ts`. Calls that poll or load in the background pass `{ quiet: true }`, so a
failure shows UC-15's own message in the page instead of the global error toast.

## Decisions

- **Through the gateway only.** UC-15 refuses any call without the gateway's key, and the key never
  reaches the browser. The dev proxy sends `/uc15api` to the gateway on 8080, not to UC-15.
- **Published regulation text only.** The "client's own document" option was removed (commit
  `ce84933`): UC-15 reads only open-access regulation text.
- **Limits checked before sending**, matching the gateway and UC-15: 20 MB JSON, 5 million
  characters, 50 documents, 25 MB a file, 80 MB a form. An idempotency key goes with every start.
- **Library tab by regulator, then pages.** The library holds tens of thousands of records (63,604
  on 8 Dec) and loading them all took over three minutes. UC-2 has no title search, so a regulator
  is chosen first and its regulations load newest first, 50 at a time. `?regulation=<id>` reads
  that one record. The regulator list is UC-2's `GET /trigger/regulators`, filtered by display
  name (see backend points).
- **Model choice from UC-15's shortlist only.** The picker appears when `GET /v1/options` returns
  options; the reviewer list leaves out the extractor's model family; nothing is sent when the
  default pair is kept. Whether the choice is offered is decided in UC-15's `config/llm.yml`.
- **Review counts in the analyses list.** Queue and Overview read each row's `summary` instead of
  opening every analysis.
- **Nothing hidden by permission inside a screen yet**, as in the other modules (decision of
  2026-12-02).

## Backend points

- **UC-2 regulator filter:** `GET /regulations?regulator=` matches the display name; for 11 of
  UC-2's regulator keys the key finds nothing while the display name finds their records (for example
  `CBB`, 0 against 34,859). This module
  sends display names. The Compliance Rule List sends keys, so those regulators show no rows there.
- **UC-2 regulators missing from `/trigger/regulators`** (for example Qatar Financial Centre
  Legislation) can't be chosen on the library tab; their records are analysed from Regulation detail.
- **Records with no stored text** (PDF publications) can't be analysed from the library; the page
  says so and points to the upload tab.
- **UC-15 roles:** the gateway admits anyone with `UC15.ANALYSIS:VIEW`, but UC-15 itself admits only
  the `officer` role, so a view-only role is refused until the suite roles are settled.

## Waiting on

- Abeer: the Analyse button and the Requirements tab on her library pages; a reviewer for the pull request.
- Hamdia: whether people are offered the model choice.
- Suite roles (Juzer): corrections, the review queue and pause/resume for people in the suite.

## Check

Checked on 8 Dec against UC-2 (local copy of its database), UC-15 (its own local database), the
gateway and identity: no UC-15 console errors; `ng build` clean apart from the bundle budget and
`preloading.css` warnings, which were there before.

1. Identity on 8090, crawler API on 8000, UC-15 on 8015, gateway on 8080, `npm start`; sign in with
   an `officer` account.
2. Overview: the "Requirements to review" tile shows a number.
3. Regulation detail of a record with text: **Analyse** opens New Analysis on it. Start; the Queue lists
   it and it finishes (a short article costs well under a cent).
4. Open it: the summary, the four tabs and Export work. The Requirements tab on Regulation detail now
   lists it.
5. New Analysis, From the library: choose a regulator; "Showing 50 of …" and "Load 50 more" work.
6. Requirement Register and Activity Register: the new rows, the side panel, Export.
7. As an `admin`: Service Health shows UC-15 healthy.
