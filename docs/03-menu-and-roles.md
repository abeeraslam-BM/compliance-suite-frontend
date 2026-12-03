# 03. Menu in code and roles

Date: 2026-11-27. Goal: the sidebar comes from the repository, filtered by the signed-in user's
roles, with the menu components unchanged.

## Before

`MenuService` fetched a flat list of menu rows from the platform Configuration service. The
sidebar (`app.menu.ts`) groups the rows by `parentId` and hands them to `app.menuitem.ts`.

## After

| File | Role |
|---|---|
| `src/app/core/config/menu.ts` | the list (`MENU`): groups with `route: null`, entries with `parentId` pointing at the group, optional `roles` |
| `src/app/layout/models/MenuRouteInfo.ts` | the row shape the menu components render, plus the `roles` field |
| `src/app/layout/service/app.menu.service.ts` | returns `MENU` filtered by `LocalAuthService.hasAnyRole()`; a group with no visible child is dropped; same method names as before |
| `src/app/core/guards/role.guard.ts` | reads `data.roles` on a route; without one of them the user is sent to `/notfound` |

The menu hides an entry; the guard refuses the route. Both are needed: hiding is not protection,
and the guard alone leaves dead entries in the sidebar.

## Rules for adding a screen

1. Add the route in the feature's `*.routes.ts` with `data: { breadcrumb: 'Label' }` and, when
   restricted, `canActivate: [roleGuard]` and `data.roles`.
2. Add a row in `core/config/menu.ts` with the same label, the route, an icon from PrimeIcons
   (`pi pi-...`) and the same roles.
3. Nothing else. The breadcrumb reads the route data; the sidebar reads the list.

## Roles

| Role | Sees |
|---|---|
| Reader | Overview, library, rule list, requirement and activity registers, policy library, ask |
| Compliance Officer | the above plus update queue, sync, analysis queue, compliance checks |
| Administrator | everything, plus the Administration group |

The names live in `ROLES` in `core/models/app-user.model.ts`; use the constant, never the string.

## Check

1. Sign in as `reader` / `Reader@123`: no Administration group, no Update Queue, no Sync.
2. Type http://localhost:4200/admin/users in the address bar: not-found page.
3. Sign in as `admin`: all groups present; `/admin/users` opens its placeholder.
4. Every entry opens a page whose breadcrumb matches the entry label.
