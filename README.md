# Compliance Suite front end

Angular front end for the compliance suite: the regulatory library (UC-02), compliance analysis
(UC-15) and the policy module (UC-108) in one application. Angular 19, PrimeNG 19 (Aura preset),
Tailwind. Sign-in, users and permissions come from the suite's identity service; each module talks
to its own API through the reverse proxy.

State on 2026-12-03: UC-02 complete, UC-108 ported, administration built, UC-15 placeholders.

## Start here

1. `docs/00-start-here.md`: prerequisites, run it, sign in.
2. `docs/11-run-locally.md`: all the services on one machine.
3. `docs/01-strip-platform.md` to `docs/10-admin.md`, and `docs/13-uc15-module.md`: how the application was built, one step per
   file. Each says what changed, where, why, and how to check it.
4. `docs/12-uc15-module.md`: the steps for adding the UC-15 module the same way.
5. `handoff/standalone-plan.md` (scope and phases) and `handoff/gateway-integration-plan.md`
   (permissions and the gateway).

## Run locally

```
npm ci
npm start            # ng serve with proxy.conf.json, http://localhost:4200
```

Three services, each started from its own repository:

```
# compliance-suite-gateway/identity: sign-in, users and roles (docs/07)
.venv\Scripts\python -m uvicorn --factory app.main:create_app --host 127.0.0.1 --port 8090
# UC-2-Regulatory-Compliance-Library: the crawler API
.venv\Scripts\python -m uvicorn apis.pipeline_api:app --host 127.0.0.1 --port 8000
# UC-108_policy-module_backend: the policy API (docs/09 for its database and .env)
.venv\Scripts\python -m uvicorn api.app:app --host 127.0.0.1 --port 8108
# uc-15-requirements-and-activities: the UC-15 API, reached only through the gateway (docs/11 §5)
venv\Scripts\python.exe -m uvicorn api.app:create_app --factory --host 127.0.0.1 --port 8015
# compliance-suite-gateway: nginx on 8080, holds UC-15's gateway key
C:\tools\nginx\nginx.exe -p gateway -c nginx.conf
```

`proxy.conf.json` maps all four prefixes (`/auth`, `/crawlerapi`, `/policyapi`, `/uc15api`) to
the suite gateway on 8080, which checks the sign-in cookie and the route permissions and forwards
to the services above. So the gateway must be running for any screen to load (docs/11).

Sign in with an account created in the identity service (`python -m app.cli create-user`). Roles
in the alpha: `officer` (the compliance screens) and `admin` (users, settings and health). An
account with both roles sees everything.

## Screens

| Menu group | Entry | Route | Backend |
|---|---|---|---|
| Home | Overview | `/overview` | crawler API |
| Compliance Management | Compliance Library, Library Details, Add regulation, Regulation detail | `/regulatory/library`, `/regulatory/library/browse/:categoryId`, `/regulatory/library/new`, `/regulatory/library/:id` | crawler API |
| Compliance Management | Compliance Rule List | `/regulatory/rules` | crawler API |
| Regulatory Update Review | Regulatory Update Queue, Review | `/regulatory/updates`, `/regulatory/updates/:runId/changes/:changeId` | crawler API |
| Regulatory Update Review | Regulator Monitoring | `/regulatory/monitoring` | crawler API |
| Regulatory Update Review | Sync Configuration | `/regulatory/sync` | crawler API |
| Compliance Analysis | Analysis Queue, New Analysis, Analysis, Requirement Register, Activity Register | `/analysis/queue`, `/analysis/new`, `/analysis/:jobId`, `/analysis/requirements`, `/analysis/activities` | UC-15 through the suite gateway (`docs/13`) |
| Policy and Procedure | Policy Home, Policies and Procedures, Upload, Document, Compliance Checks, Ask the Library, Policy Configuration | `/policy/...` | policy API (ported from the UC-108 front end, `docs/09`) |
| Administration | Users and Roles | `/admin/users` | identity service (`docs/10`) |
| Administration | Application Settings | `/admin/settings` | none: a map of where settings live |
| Administration | Service Health | `/admin/health` | all three, health routes |

Every function a screen can have is built; hiding buttons per permission waits for the roles to
be confirmed (`handoff/gateway-integration-plan.md`). The crawler API routes behind the UC-02
screens are listed in `docs/08-uc2-complete.md` and `handoff/spec.md`.

## Code layout

```
src/app.config.ts                 providers: router, HTTP + interceptors, PrimeNG theme, toast
src/app.routes.ts                 one lazy entry per feature; auth, permission and home guards
src/app/core/
  config/menu.ts                  the sidebar, in code, with the permission per entry
  models/app-user.model.ts        the session (UserSession) and the PERMISSIONS codes
  services/auth.service.ts        sign-in, refresh, logout and profile against /auth
  services/login.service.ts       logout and landing page
  services/current-user.service.ts the session as the top bar and the policy screens read it
  guards/                         auth, guest, permission, home
  interceptors/                   error toast (globalinterceptor), refresh and retry on 401 (session)
src/app/layout/                   shell: layout, top bar, sidebar, menu, breadcrumb, theme (not edited)
src/assets/layout/                shell styles (not edited)
src/app/features/
  regulatory-library/             UC-02: pages, components, models, services, utils, routes
  policy/                         UC-108: ported feature under a shell component (bell, pop-ups)
  admin/                          Users and Roles, Application Settings, Service Health
  overview/                       home page
  analysis/                       UC-15: queue, new analysis, analysis detail, registers (docs/13)
src/app/shared/components/        placeholder page, stat card
src/app/pages/                    login, not found
```

## Container

```
docker build -t compliance-suite-frontend .
docker run -p 8081:80 -e IDENTITY_UPSTREAM=identity-host:8090 -e CRAWLER_API_UPSTREAM=api-host:8000 -e POLICY_API_UPSTREAM=policy-host:8108 -e UC15_API_UPSTREAM=gateway-host:8080 compliance-suite-frontend
```

## Conventions

- Feature folder: `pages/`, `components/`, `models/`, `services/`, `utils/`, one `*.routes.ts`.
- One `@Injectable({ providedIn: 'root' })` service per API; one method per endpoint; no HTTP in components.
- Models named and shaped as the API returns them.
- Lazy routes with `data: { breadcrumb }`; the menu label in `core/config/menu.ts` is the same string.
- No file under `src/app/layout/` or `src/assets/layout/` is edited; no feature defines its own colours.
- `npm run format` before every pull request. No new packages without agreement.

## Known gaps

- Backend points the screens work around are listed per module: `docs/08-uc2-complete.md`
  (crawler API), `docs/09-uc108-port.md` (policy API), `docs/10-admin.md` (identity service),
  `docs/13-uc15-module.md` (UC-15, and UC-2's regulator filter).
- The crawler API has no text search, sort or date filter on `/regulations` (the rule list applies
  them to the loaded page) and no server-side sync scope, schedule or saved views.
