# 04. HTTP, interceptors and the proxy

Date: 2026-11-27. Goal: two interceptors, two backend prefixes, the same behaviour in development
and in the container.

## Interceptors

`src/app.config.ts` registers, in order:

| Interceptor | Does |
|---|---|
| `core/interceptors/globalinterceptor.interceptor.ts` | one error toast per failed HTTP call through `ErrorHandlerService`. The System X2 version also set the tenant header and the credentials flag for the platform cookie; both are gone |
| `core/interceptors/identity-headers.interceptor.ts` | on every call whose URL starts with `/crawlerapi` or `/policyapi`, adds `X-Request-ID`, `X-User-ID`, `X-User-Roles`, `X-Use-Case`, `X-Client-App` from the session. Neither backend authenticates; these headers are how they know who acted. When the APIs move behind the platform gateway, this interceptor is deleted and the gateway stamps the same headers |

Removed: token refresh (platform cookie), config audit (platform header), local mock (platform
stand-in). The request for `/config/users.json` passes through both interceptors untouched.

## Proxy in development

`proxy.conf.json`, used by `npm start`:

| Browser prefix | Target | Prefix stripped |
|---|---|---|
| `/crawlerapi` | http://localhost:8000 | yes |
| `/policyapi` | http://localhost:8001 | yes |

So a service with `readonly baseUrl = '/crawlerapi'` calling `${baseUrl}/health` reaches
`http://localhost:8000/health`. Both backends default to port 8000; the policy API is started on
8001 (`python -m uvicorn api.app:app --port 8001`). No backend code changes.

## Proxy in the container

`nginx.conf` does the same with two `location` blocks and two environment variables,
`CRAWLER_API_UPSTREAM` and `POLICY_API_UPSTREAM`, substituted at container start (`Dockerfile`).
Defaults are `localhost:8000` and `localhost:8001`.

## Rules

- A feature service names its backend once, in `readonly baseUrl`. Components never build URLs.
- No absolute backend URLs anywhere in `src/`; the prefix is the contract.
- A new backend means one line in `proxy.conf.json`, one block in `nginx.conf`, one variable in
  the `Dockerfile`, and one entry in the interceptor's prefix table.

## Check

1. Start the crawler API on 8000 and `npm start`; sign in; open the Sync Configuration screen.
2. Browser developer tools, Network tab: the request to `/crawlerapi/health` returns 200 and its
   request headers include `X-User-ID: admin` and `X-Use-Case: uc02-regulatory-library`.
3. Stop the API and reload: the screen shows its error state and one toast appears.
