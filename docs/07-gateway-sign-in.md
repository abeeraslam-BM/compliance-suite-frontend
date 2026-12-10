# 07. Sign-in through the suite identity service

Date: 2026-12-01. Goal: sign in the way the compliance suite gateway expects
(`compliance-suite-gateway/docs/FRONTEND_NOTES.md`), so the same build works on a laptop today and
behind the gateway later. Replaces `docs/02-local-login.md`.

## The contract

| Call | Used for |
|---|---|
| `POST /auth/login` `{userId, password}` | sign in; `401 {"detail": "Sign-in failed"}` for every failure, `429` when rate-limited |
| `GET /auth/me/profile` | the profile: `userId, name, email, department, designation, roles[], permissions[]` |
| `POST /auth/refresh` | new cookies, `204`; `401` means the sign-in has ended |
| `POST /auth/logout` | always `204` |

- The sign-in lives in two HttpOnly cookies the identity service sets (`suite_access`, 15 minutes;
  `suite_refresh`, at most 8 hours, path `/auth`). The app never reads or stores a token.
- Access is by permission code (`SCREEN:ACTION`), never by role name. The gateway checks the same
  codes on every call; the app only hides what the user cannot do.
- The browser sends no identity headers. The gateway strips any it receives and stamps the real
  ones itself.

## What changed

| File | Role |
|---|---|
| `src/app/core/models/app-user.model.ts` | `UserSession` is the profile; `PERMISSIONS` lists the codes the app tests |
| `src/app/core/services/auth.service.ts` | `login`, `restore` (on app start, once), `whenRestored` (the guards wait on it), `refresh` (one shared call), `reloadProfile`, `logout`, `hasPermission`; the profile as a signal |
| `src/app.config.ts` | `provideAppInitializer` calls `restore()` on start, so a refresh keeps the user signed in. The first navigation runs at the same time (`withEnabledBlockingInitialNavigation` is itself an initializer), so every guard awaits `whenRestored()` before reading the profile; interceptors `[globalinterceptor, session]` |
| `src/app/core/interceptors/session.interceptor.ts` | `401`: one shared refresh, then the call again once; refresh failed: forget the profile, go to `/login?returnUrl=…`. `403`: one message and the profile fetched again |
| `src/app/core/interceptors/globalinterceptor.interceptor.ts` | no toast for `/auth/...` calls or for `401` / `403` |
| `src/app/core/guards/auth.guard.ts` | after `whenRestored()`: not signed in sends to `/login` with the requested URL as `returnUrl` |
| `src/app/core/guards/permission.guard.ts` | `canActivateChild` on the layout route: a route with `data.permission` the user lacks goes to not-found |
| `src/app/core/guards/home.guard.ts`, `LoginService.homeUrl()` | the empty path goes to the first menu entry the user may open |
| `src/app/core/config/menu.ts`, `layout/models/MenuRouteInfo.ts` | `permission` per entry instead of `roles`; `MenuService` filters with `hasPermission` |
| `src/app.routes.ts` | login page at `/login` (not under `/auth`, which the gateway routes to the identity service); `data.permission` on every module route |
| `src/app/pages/auth/components/login/login.component.ts` | posts to the service; one neutral failure message; honours `returnUrl` |
| `proxy.conf.json`, `nginx.conf`, `Dockerfile` | `/auth` → identity service (port 8090, prefix kept); policy API port 8108 |
| Deleted | `local-auth.service.ts`, `utils/sha256.ts`, `role.guard.ts`, `identity-headers.interceptor.ts`, `pages/auth/auth.routes.ts`, `public/config/users.json` |

## Decisions

- **Profile in memory, not in storage.** The cookies are the session; the profile is re-fetched on
  every page load. Nothing about the user is written to `sessionStorage` or `localStorage`.
- **One refresh at a time.** `AuthService.refresh()` shares one in-flight request. A refresh token
  works exactly once; two parallel refreshes look like a stolen token and sign the user out
  everywhere.
- **Fail closed.** No permission is assumed until the profile has loaded. A user with no permission
  for any menu entry lands on not-found.
- **Not-found, not "access denied".** A route the user lacks the permission for shows the
  not-found page, so the app does not confirm which pages exist.
- **Home depends on the user.** The Compliance Library when the user may open it, otherwise the
  first menu entry they hold. An Administrator holds no compliance permission in the alpha (the
  gateway's seed data: "no compliance data") and lands on Users and Roles. A person who needs
  both sides holds both roles, as the gateway README's own first-admin example does
  (`--roles admin,officer`).
- **Idle sign-out unchanged.** `IdleService` still signs out after 15 minutes; `LoginService.logout()`
  now posts to `/auth/logout` first, as the notes require.
- **The local login is gone**, not kept behind a flag. The identity service runs on a laptop with
  three commands, and one sign-in path is less to maintain.

## Run the identity service

From `compliance-suite-gateway/compliance-suite-gateway/identity` (its README has the full steps):

```
py -3.13 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env
.venv\Scripts\python -m app.cli create-admin --user-id admin --name "Suite Administrator" --roles admin
.venv\Scripts\python -m app.cli create-user --user-id officer --name "Compliance Officer" --roles officer
.venv\Scripts\python -m uvicorn --factory app.main:create_app --host 127.0.0.1 --port 8090
```

Passwords are typed in (12 to 128 characters). Open the app on `localhost`, not `127.0.0.1`: the
cookies are host-only. On a machine with Smart App Control, the first import of a newly installed
compiled module may be blocked once; run the command again.

## Check

1. Identity service on 8090, `npm start`, open the Local URL. You land on `/login`.
2. Wrong password: "Sign-in failed. Check your details or try again later.", password cleared. Five
   wrong attempts lock the account for 15 minutes with the same message.
3. Sign in as the officer: Compliance Library; the topbar avatar shows the initials; the menu shows
   Home, Compliance Management, Regulatory Update Review, Compliance Analysis, Policy and Procedure,
   and no Administration.
4. Refresh the page: still signed in (DevTools, Network: `GET /auth/me/profile` 200).
5. Open `/admin/users` as the officer: not-found. Type `/regulatory/rules`, sign out, sign in
   again from the `?returnUrl=` link: you land on the rule list.
6. Sign in as the admin: Users and Roles; only the Administration group in the menu.
7. Leave the tab idle 15 minutes: warning at 14, then the login page; `POST /auth/logout` in the
   Network tab.
8. In DevTools, Application, Cookies: `suite_access` and `suite_refresh` are HttpOnly; nothing in
   Session Storage or Local Storage names the user.
