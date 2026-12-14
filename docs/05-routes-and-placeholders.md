# 05. Routes and placeholder pages

Date: 2026-11-27. Goal: every menu entry opens a page from day one, so the navigation, breadcrumbs
and role guards can be checked before the screens exist.

## Top-level routes

`src/app.routes.ts`:

| Path | Loads | Guard |
|---|---|---|
| `/auth/...` | `pages/auth/auth.routes.ts` | guest guard on the login page |
| `/` (layout) | `AppLayout` with the children below | auth guard |
| `/` | redirect to `/regulatory/library` | |
| `/overview` | `features/overview/overview.routes.ts` | |
| `/regulatory/...` | `features/regulatory-library/regulatory-library.routes.ts` (UC-02, built) | |
| `/analysis/...` | `features/analysis/analysis.routes.ts` (UC-15) | role guard on the queue |
| `/policy/...` | `features/policy/policy.routes.ts` (UC-108) | role guard on checks |
| `/admin/...` | `features/admin/admin.routes.ts` | role guard, Administrator, on the whole group |
| `/notfound`, `**` | not-found page | |

Each feature folder owns its `*.routes.ts`; the top-level file only mounts it with the module's
first breadcrumb.

## The placeholder

`src/app/shared/components/placeholder-page/placeholder-page.component.ts` renders the route's
`data.breadcrumb` as the title and `data.placeholder` as a one-line note. A route becomes real by
replacing its `loadComponent` with the page; the breadcrumb, roles and menu row stay.

## Feature folders created

```
src/app/features/overview/overview.routes.ts
src/app/features/analysis/analysis.routes.ts     queue, requirements, activities
src/app/features/policy/policy.routes.ts         library, checks, ask
src/app/features/admin/admin.routes.ts           users, settings, health
```

They hold routes only. Pages, services, models and utils are added under them following the
layout of `features/regulatory-library/`.

## Naming

- Project name `standalone-system-frontend` in `package.json` and `angular.json`; build output in
  `dist/standalone-system-frontend`. Renamed to `compliance-suite-frontend` on 2026-12-03 (folder, project
  and build output alike).
- Browser title "Compliance Suite" in `src/index.html`.

## Check

1. Signed in as `admin`, click every sidebar entry: each opens a page, the breadcrumb shows the
   group and the entry, no console errors.
2. The topbar's Settings entry and its User Settings placeholder were removed on 2026-12-14; theme and layout live behind the palette icon. (The Dashboards and Upcoming
   Deadlines buttons were removed on 2026-12-09.)
3. `npm run build` is clean.

## Next steps (from `handoff/build-plan.md`)

1. Run the UC-02 screens against the crawler API and fix mismatches.
2. Administration: users and roles editor, settings, health.
3. Port the `policy-compliance` feature from the UC-108 front end into `features/policy/`.
4. UC-15 screens in `features/analysis/`.
5. Overview counts.
