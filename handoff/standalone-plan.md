# Standalone compliance system: plan

Status date: 2026-11-26. Supersedes the scope in `spec.md` section 7 (UC-02 screens only).

## Decision

The front end becomes a standalone product with the Risk Nucleus look and feel but no dependency
on System X2 services. It carries three modules against two backends:

| Module | Use case | Backend | Proxy prefix |
|---|---|---|---|
| Regulatory Library and Update Review | UC-02 | UC-2-Regulatory-Compliance-Library API (`apis/pipeline_api.py`) | `/crawlerapi` → port 8000 |
| Compliance Analysis (requirements, activities, gap analysis) | UC-15 | same API, the analysis endpoints (as planned; built against UC-15's own API instead, see phase 2) | `/crawlerapi` |
| Policy and Procedure (library, checks, ask) | UC-108 | UC-108_policy-module_backend (`api/app.py`) | `/policyapi` → port 8001 |

Both backends default to port 8000. The policy API runs on 8001 for this system; no backend code
changes, only the uvicorn command. The policy backend already reads the UC-02 library itself
(`regulation_source` in its `config/agent.yml`), so the UC-02 to UC-108 link stays server-side.

User decisions on 2026-11-26: all three use cases in scope; login and users front-end only for
now; remaining System X2 modules removed and a small own Administration area built instead.

## Phase 0: standalone shell

Remove: `configuration`, `dynamicfieldsform`, `workflow`, `rcsa`, `actionplan`, `qna`,
`incidentmanagementandlossdata`, the `/api/*` mock interceptor, token-refresh and config-audit
interceptors, tenant handling, the platform login page.

Build:
- Login page in the same style; users and roles from a configuration file shipped with the app
  (a gate, not security; real authentication is a later backend change). Session kept in
  `sessionStorage`; auth guard and role guard.
- Menu model in code, filtered by role, replacing the Configuration menu service.
- Profile, user settings (theme, layout) kept from the shell without their platform calls.
- Administration: users and roles editor (same configuration file format, exportable), application
  settings (API endpoints, schedule preference, review defaults), health page for both backends.
- Layout, topbar, breadcrumbs, theme untouched.

## Phase 1: UC-02 complete

Status 2026-12-02: in progress. Regulator Monitoring page (alerts, staleness, monitor jobs with
Run now, legacy pipeline status), Add regulation page (typed in, or a PDF/DOCX upload with the
analysis skipped), Edit dialog and version activation on the detail page, Service Health page under
Administration. Not built: `/schedule` (writes the legacy in-API pipeline schedule for SBP, SECP and
SAMA only; the monitor jobs run from `config/scheduler.yml`), the admin cache routes.

Existing: library tree, regulation detail, rule list, update queue, change review, sync
configuration. Add: alerts list (`/alerts`), regulator status and staleness (`/status/full`,
`/status/{regulator}`, `/monitoring/staleness`, `/trigger/monitor`), regulation add, edit and
upload (`/regulations/add`, `PUT /regulations/{id}`, `/upload-regulation`), version activation
(`PATCH /regulation/{id}/versions/{version}/status`, `/versions/active`), scheduler and health
page (`/scheduler/jobs`, `/health`, `/metrics`). Not built: admin cache tools (`/admin/*`); the
Developer Implementation Guide does not allow a front end to call platform services such as the cache.

## Phase 2: UC-15 compliance analysis

**Done 2026-12-08, differently from the plan below** (`docs/13-uc15-module.md`). UC-15 became its own
service with its own database, reached through the suite gateway as `/uc15api`, not the crawler API's
analysis endpoints. Built: Analysis Queue, New Analysis (library or upload), analysis detail with
export, Requirement and Activity Registers across regulations (the cross-regulation list endpoint
asked for below now exists in UC-15), and links from the Overview, Regulation detail, Library Details and Service Health.
Model choice: offered from UC-15's approved shortlist only, never a free model name, as the lead
asked on 2026-11-26. Gap analysis and control or KPI mappings were not part of this phase.

The original plan:

Per regulation: start analysis (`POST /regulation/{id}/analyze`, staged and full analysis
triggers), progress (`GET /regulation/{id}/analyze`, `/analysis/batches/{id}`), requirements with
nested activities (`/regulation/{id}/requirements`), flat activities
(`/regulation/{id}/activities`), analysis versions and activation, executive summary and
requirement detail (`/compliance-analysis-v2/...`), requirement, control and KPI mappings.
Cross-regulation: requirement list and activity list screens (the Risk Nucleus ones), batch
analysis trigger, gap analysis (single, multi, multi-docs, session results), standalone document
analysis (`/analyze/document`). Not built: LLM model selection or settings; the guide does not allow
the caller to pick a model (rule 2, release checklist item 2). A read-only usage view at most, if asked.
Screens show `decision_path`, `needs_human` and `citations` whenever the backend returns the guide's
response envelope (section 4.4).

Backend gap to raise: no endpoint lists requirements or activities across regulations; the
cross-regulation screens either call per regulation or get a new list endpoint.

## Phase 3: UC-108 policy module

Status 2026-12-03: done. The feature is in `src/app/features/policy/` under a shell component
that carries the check bell and pop-ups (the layout folder is not edited); links rewritten to
`/policy/...`; `SUPPRESS_ERROR_TOAST` added to the interceptor. See `docs/09-uc108-port.md`.

Port the consolidated `policy-compliance` feature from the UC-108 front end (home, checks hub,
library, upload, document view, regulation checks with new, bulk, check and finding pages, policy
checks, ask, configuration, report template). It already targets `/policyapi` and needs only the
shell changes. The older `policy`, `policy-check` and `regulation-check` demo features are not
ported unless asked.

## Phase 4: cross-cutting

Home dashboard with counts from all three modules; identity headers on both proxies; nginx with
two upstreams (`CRAWLER_API_UPSTREAM`, `POLICY_API_UPSTREAM`); Dockerfile on the unprivileged nginx
image with a read-only root filesystem; CI pipeline (build, lint, dependency audit, secret scan, image
scan); README, CHANGELOG and this folder; specs for services and utilities.

## Alignment with the Developer Implementation Guide

The front end is layer 1: it collects input, shows results and captures the human decision, and never
calls a model or a platform service. The reverse proxy and the local login are interim stand-ins for the
API gateway and SSO; the identity headers are sent in the guide's shape (section 4.3) from an
interceptor that is deleted when the gateway stamps them.

## Order of work

Phase 0 first, since every other phase sits on it. Then phase 1 (smallest), phase 3 (a port, not a
rewrite), phase 2 (new screens), phase 4 throughout.
