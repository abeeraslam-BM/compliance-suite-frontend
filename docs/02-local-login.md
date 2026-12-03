# 02. Own login and session

Date: 2026-11-27. Goal: sign in without System X2, keep the login page's look, keep the layout
untouched.

> **Superseded on 2026-12-01 by `docs/07-gateway-sign-in.md`.** The local user list, the SHA-256
> check and the `sessionStorage` session described here were replaced by the suite's identity
> service. Kept as the record of the step; the file names below no longer exist.

## Before

The login page posted to the platform Identity service: the tenant came from the URL
(`/auth/login/:tenantname`), the password was encrypted with an RSA public key and an AES key, the
token came back as an HttpOnly cookie, and the auth guard asked the Identity "me" endpoint on
every fresh load. Locally all of that was answered by a mock interceptor.

## After

| File | Role |
|---|---|
| `public/config/users.json` | the user list: user id, name, email, department, roles, SHA-256 hash of the password |
| `src/app/core/models/app-user.model.ts` | the role names (`ROLES`), the user row (`AppUser`), the session (`UserSession`) |
| `src/app/core/services/local-auth.service.ts` | loads the user list once, checks id and password, keeps the session in `sessionStorage` under `app.session.v1`, exposes `session`, `isAuthenticated`, `roles`, `hasAnyRole()` |
| `src/app/core/services/login.service.ts` | `logout()` (clears the session, goes to `/auth/login`) and `showDashboards()` (goes to the home route); same name and members as before, so the topbar and the idle service are unchanged |
| `src/app/core/services/current-user.service.ts` | the session as the topbar shows it (`profile`, `initials`); same name and members as before |
| `src/app/core/guards/auth.guard.ts` | session present, else `/auth/login` |
| `src/app/core/guards/guest.guard.ts` | on the login page with a session, go to the home route |
| `src/app/pages/auth/auth.routes.ts` | `/auth/login`, no tenant parameter |
| `src/app/pages/auth/components/login/login.component.ts`, `.html` | same template (logo, two fields, configurator); calls `LocalAuthService.login`, shows an inline error, lands on `/regulatory/library` |

The home and login URLs are two constants in `login.service.ts` (`HOME_URL`, `LOGIN_URL`).

## Decisions

- **Hashed passwords.** The file ships with the bundle, so anyone can read it; hashing keeps the
  plain passwords out of the repository. It is a gate, not security. Real authentication arrives
  with the identity server and replaces `LocalAuthService` only.
- **Session per tab.** `sessionStorage` survives a refresh and ends when the tab closes; a second
  tab asks for sign-in. To share the session across tabs, change the storage in
  `local-auth.service.ts` to `localStorage` and nothing else.
- **No tenant.** One deployment, one organisation.
- **Idle sign-out kept.** `idle.service.ts` still signs out after fifteen minutes of inactivity
  and warns one minute before; it calls `LoginService.logout()`.

## Add a user

Compute the hash and add a row to `public/config/users.json`:

```
python -c "import hashlib; print(hashlib.sha256('TheirPassword'.encode()).hexdigest())"
```

Roles are the strings in `ROLES` (`Administrator`, `Compliance Officer`, `Reader`). The
Administration screen for this is a placeholder (`docs/05`).

## Check

1. `npm start`, open http://localhost:4200. You are sent to `/auth/login`.
2. Sign in with a wrong password: inline error, password field cleared.
3. Sign in with `admin` / `Admin@123`: you land on the Compliance Library, the avatar in the
   topbar shows "SA", the profile menu shows the name, email and the Administrator tag.
4. Refresh the page: still signed in.
5. Open a new tab on http://localhost:4200: login page (per-tab session).
6. Profile menu, Logout: back on the login page; typing `/regulatory/library` returns you there.
