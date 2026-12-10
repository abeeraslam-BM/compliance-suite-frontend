# 04. HTTP, interceptors and the proxy

Date: 2026-11-27. Goal: two interceptors, two backend prefixes, the same behaviour in development
and in the container.

## Interceptors

`src/app.config.ts` registers, in order:

| Interceptor | Does |
|---|---|
| `core/interceptors/globalinterceptor.interceptor.ts` | one error toast per failed HTTP call through `ErrorHandlerService`, which reads the shapes the backends send: `{"detail": "..."}` (UC-2, gateway), `{"detail": [{"msg": ...}]}` (UC-2 invalid request), `{"error": "..."}` (UC-15), then ProblemDetails, then the HTTP status line. The System X2 version also set the tenant header and the credentials flag for the platform cookie; both are gone |
| `core/interceptors/identity-headers.interceptor.ts` | on every call whose URL starts with `/crawlerapi` or `/policyapi`, adds `X-Request-ID`, `X-User-ID`, `X-User-Roles`, `X-Use-Case`, `X-Client-App` from the session. Neither backend authenticates; these headers are how they know who acted. When the APIs move behind the platform gateway, this interceptor is deleted and the gateway stamps the same headers |

Removed: token refresh (platform cookie), config audit (platform header), local mock (platform
stand-in). The request for `/config/users.json` passes through both interceptors untouched.

## Proxy in development

`proxy.conf.json`, used by `npm start`:

| Browser prefix | Target | Prefix stripped |
|---|---|---|
| `/auth` | http://localhost:8080 (the suite gateway) | no |
| `/crawlerapi` | http://localhost:8080 | no; the gateway strips it before the crawler API (8000) |
| `/policyapi` | http://localhost:8080 | no; the gateway strips it before the policy API (8108) |
| `/uc15api` | http://localhost:8080 | no; the gateway keeps it and adds UC-15's key (8015) |

So a service with `readonly baseUrl = '/crawlerapi'` calling `${baseUrl}/regulations` reaches the
gateway, which checks the sign-in cookie and the route's permission (`compliance-suite-gateway/
gateway/routes/uc2.yaml`) and forwards to `http://localhost:8000/regulations`. A route the gateway
does not list answers 404, a permission the account lacks 403, and more than the route's
requests-per-minute 429. Before 2026-12-09 the proxy went straight to each service's port and none
of those checks applied, which hid three mismatches (docs/11 section 6). No backend code changes.

## Proxy in the container

In deployment the suite gateway serves the built app itself (docs/11 section 8), and nothing here
applies. For running the app on its own: `nginx.conf` does the same with two `location` blocks and two environment variables,
`CRAWLER_API_UPSTREAM` and `POLICY_API_UPSTREAM`, substituted at container start (`Dockerfile`).
Defaults are `localhost:8000` and `localhost:8001`. Each block sets `client_max_body_size` to the
gateway's limit for that service (25 MB crawler, 50 MB policy, 80 MB UC-15); nginx's default of
1 MB refused larger uploads with a 413 before they reached the backend.

## Rules

- A feature service names its backend once, in `readonly baseUrl`. Components never build URLs.
- No absolute backend URLs anywhere in `src/`; the prefix is the contract.
- A new backend means one line in `proxy.conf.json`, one block in `nginx.conf`, one variable in
  the `Dockerfile`, and one entry in the interceptor's prefix table.

## Check

1. Start the services and the gateway (docs/11) and `npm start`; sign in; open the Sync Configuration screen.
2. Browser developer tools, Network tab: the request to `/crawlerapi/regulations` returns 200 and its
   request headers include `X-User-ID: admin` and `X-Use-Case: uc02-regulatory-library`.
3. Stop the API and reload: the screen shows its error state and one toast appears.
