# 00. Start here

For anyone joining the standalone system front end. Thirty minutes from clone to a signed-in
screen.

## What this is

One Angular application with the System X2 look that covers three use cases against three backends:

| Module | Use case | Backend | Prefix in the browser |
|---|---|---|---|
| Regulatory Library, Update Review | UC-02 | crawler API (UC-2-Regulatory-Compliance-Library, `apis/pipeline_api.py`) | `/crawlerapi` |
| Compliance Analysis | UC-15 | UC-15 API (uc-15-requirements-and-activities, `api/app.py`), through the suite gateway (`docs/13`) | `/uc15api` |
| Policy and Procedure | UC-108 | policy API (UC-108_policy-module_backend, `api/app.py`) | `/policyapi` |

Nothing in it calls System X2. Login, users, roles and the menu belong to this app
(`docs/02` to `docs/04`).

## Prerequisites

- Node 20 and npm. Check with `node -v`.
- The crawler API repository, runnable (`python -m uvicorn apis.pipeline_api:app --port 8000`).
- The policy API repository, runnable on 8108 (`python -m uvicorn api.app:app --port 8108`).
- The compliance suite gateway repository: its identity service on 8090 (`docs/07-gateway-sign-in.md`).
  Not needed until the policy screens exist.
- For the Compliance Analysis screens: the UC-15 repository on 8015 and the gateway's nginx on 8080
  (`docs/11-run-locally.md` §5).
- An editor with the Angular language service and Prettier.

## Run it

```
npm ci
npm start
```

Sign-in needs the suite's identity service running on port 8090 (`docs/07-gateway-sign-in.md`,
section "Run the identity service"). Open the Local URL `npm start` prints. You land on the login
page. Sign in with the officer account you created there; you land on the Compliance Library. An
admin account lands on Users and Roles, because the Administrator role holds no compliance data.

Without the crawler API running, the UC-02 screens show their error state and a toast; the
shell, login, menu and placeholders work regardless. Without the identity service, the login page
says sign-in is unavailable.

## Find your way

```
src/app.config.ts        how the app is wired (router, HTTP, theme)
src/app.routes.ts        the top-level routes, one per feature folder
src/app/core/            sign-in, guards, interceptors, permissions, the menu list
src/app/layout/          the System X2 shell, not edited
src/app/features/        one folder per module
docs/                    this folder: one file per step of the standalone build
handoff/                 scope, schedule, what to understand
```

## Read next

- `docs/01-strip-platform.md` through `docs/11-run-locally.md`, then `docs/13-uc15-module.md`, in order. Each is
  short and ends with a check you can run.
- `handoff/understanding-plan.md` before building a feature.
- The reference feature: `src/app/features/regulatory-library/`. Open
  `pages/rules/rule-list.component.ts` and `services/crawler-api.service.ts` side by side and
  follow one table row from the endpoint to the screen.

## Working rules

- Branch per task, pull request into `main`, one review, the repository owner merges.
- `npm run format` and `npm run build` before the pull request.
- Do not edit `src/app/layout/` or `src/assets/layout/`; do not add colours in a feature.
- No new npm packages without agreement.
