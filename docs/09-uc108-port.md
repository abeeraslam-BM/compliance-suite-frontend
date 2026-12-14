# 09. UC-108 policy module ported into the suite

Date: 2026-12-03. Phase 3 of `handoff/standalone-plan.md`: the `policy-compliance` feature of the
UC-108 front end (`D:\AI\UC108\UC-108_policy-module_frontend`, commit `39ca351`) copied into this
front end as `src/app/features/policy/`, so the Regulatory Library (UC-02) and Policy Compliance
(UC-108) run in one shell against their own APIs. UC-108's screens are not changed in substance;
only the seams listed below.

## What moved

All 56 files of `features/policy-compliance/` (pages home, checks hub, library, upload, document,
ask, configuration; regulation checks with new, bulk, check and finding pages and the scoring
settings; policy checks with list, new and check pages; the clause viewer, review progress,
re-check dialog, missing-documents, notify-me, instruction-flags, stage bar; the three API
services; models and display helpers). The older `policy`, `policy-check` and `regulation-check`
demo features of the UC-108 front end were not ported, as the plan says.

## Seams changed

| Seam | In UC-108 | Here |
|---|---|---|
| Mount path | `/policy-compliance/...` | `/policy/...` (33 links rewritten, nothing else in the files touched) |
| Routes | `policy-compliance.routes.ts` | `policy.routes.ts`: the same routes under `PolicyShellComponent` |
| Signed-in user | `@/core/services/current-user.service` (fetched `/api/Identity/me/profile`) | Same import path and shape; the service already existed here as a view over `AuthService` (roles as `profiles`) |
| Quiet polling | `SUPPRESS_ERROR_TOAST` from `@/core/interceptors/globalinterceptor.interceptor` | Added to this front end's interceptor with the same name; a request carrying it fails without an error toast |
| Check bell | `app-check-bell` in the layout top bar | `PolicyShellComponent` renders it above every policy screen |
| Check pop-ups | `app-check-popups` in the layout | Same shell component; the poll of `/policyapi/check-activity` runs while a policy screen is open |
| Menu | Home, Library, Checks, Ask, Configuration | Policy Home, Policies and Procedures, Compliance Checks, Ask the Library, Policy Configuration (`src/app/core/config/menu.ts`) |
| API base | `/policyapi` inside the services | Unchanged; `proxy.conf.json` sends `/policyapi` to port 8108, the port the suite gateway expects |

The layout folder is not edited (docs/06), which is why the bell and pop-ups sit in the shell
component instead of the top bar. Moving the bell into the top bar is one line in
`app.topbar.ts` if that exception is agreed.

## Permissions

The policy mount keeps `UC108.POLICY:VIEW`; menu rows use `UC108.POLICY:VIEW` and, for Ask,
`UC108.ASK:ADD`. Since 2026-12-10 the write buttons whose routes need a code outside the officer's
bundle are shown only with that code: scoring Save, Reset and Recalculate (`UC108.SCORING:EDIT`),
saved-mapping Save and Delete (`UC108.MAPPING:EDIT`), report template Upload, Use and Go back
(`UC108.TEMPLATE:EDIT`), the library inbox's Look now and Dismiss (`UC108.INBOX:EDIT`); the
instruction flags read the check's audit trail only with `UC108.AUDIT:VIEW`, and Configuration's
Models, Organisation, Reviews and alerts and Document types tabs need `SUITE.SETTINGS:EDIT`. Not
tested yet: `UC108.REPORT:EXPORT`, `UC108.REPORT:ADD` (the officer holds both). Open with the
gateway owner: `POST /requirements/preview` (reading an uploaded requirements file in New Check)
sits under `UC108.MAPPING:EDIT`, which the officer lacks.

## Running it

The policy API must listen on 8108 (`uvicorn api.app:app --port 8108` from its own virtual
environment, with its `.env`). On this laptop that environment has no packages installed, and the
system Python resolves to the UC-2 environment, where PyMuPDF is blocked by Smart App Control, so
the module was checked here with the API down: every screen routes and renders inside the shell
and shows its own "service not running" message. The UC-02 to UC-108 link is server-side: the
policy API reads the UC-02 library itself (`regulation_source` in its `config/agent.yml`).

## Check

1. Policy API on 8108, crawler API on 8000, identity on 8090, `npm start`, sign in with an account
   holding `UC108.POLICY:VIEW`.
2. Policy and Procedure, Policy Home: the overview cards load; New regulation check opens
   `/policy/regulation-checks/new` with the regulation list from the UC-02 library.
3. Start a check; the bell above the page counts it when it ends and the pop-up offers View results.
4. Policies and Procedures, Upload: the upload form; Ask the Library: a question gets an answer with
   its sources.
