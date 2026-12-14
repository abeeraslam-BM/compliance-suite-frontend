# 11. Run the whole suite on your machine

Date: 2026-12-03. Everything the front end shows comes from three services. This page is the
shortest path to all three on one Windows laptop with SQL Server. Each service has its own
repository; nothing here changes any of them.

## 1. The front end

```
git clone <this repository> compliance-suite-frontend
cd compliance-suite-frontend
npm ci
npm start
```

Node 20. `npm start` serves `http://localhost:4200` and proxies all four prefixes (`/auth`,
`/crawlerapi`, `/policyapi`, `/uc15api`) to the suite gateway on `http://localhost:8080`
(`proxy.conf.json`, since 2026-12-09). The gateway checks the sign-in cookie, applies the route
permissions and rate limits in its `routes/*.yaml`, and forwards to the services on the ports below,
so every service and the gateway (section 5) must be running. Until 2026-12-09 the proxy went
straight to the services and skipped those checks; that is still possible for a quick look at one
backend by pointing its prefix at the service's port, but it is not how the suite behaves.
Nothing in the front end needs a `.env`.

## 2. The identity service (sign-in, users, roles), port 8090

From the `compliance-suite-gateway` repository, folder `identity`:

```
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env
.venv\Scripts\python -m app.cli create-admin --user-id manager --name "Your Name" --roles admin,officer
.venv\Scripts\python -m uvicorn --factory app.main:create_app --host 127.0.0.1 --port 8090
```

One account with both roles sees every screen. `docs/07-gateway-sign-in.md` has the detail.
Known trap: Smart App Control can block SQLAlchemy's compiled files in that environment; the
error names "Application Control policy". Ask before working around it.

## 3. The crawler API (regulatory library), port 8000

From the `UC-2-Regulatory-Compliance-Library` repository (Python 3.11):

```
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn apis.pipeline_api:app --host 127.0.0.1 --port 8000
```

It needs its `.env` (database connection, `MSSQL_*`) and a SQL Server database with the library
in it. On the team's machines that is a restore of the shared backup of `uc2-db`; the repository's
README says which. Without the database every library screen is empty.

## 4. The policy API (policies, checks, ask), port 8108

From the `UC-108_policy-module_backend` repository (Python 3.11):

```
python -m venv .venv
(Get-Content requirements.txt) -replace '^pillow==13\.0\.0', 'pillow==12.3.0' | Set-Content -Encoding utf8 requirements.local.txt
.venv\Scripts\python -m pip install -r requirements.local.txt
```

The Pillow line is needed because the pinned docling release refuses Pillow 13; keep
`requirements.local.txt` out of commits. The install is large (torch, transformers, onnxruntime).

The service needs its own SQL Server database and a `.env`. `docs/scripts/setup_uc108_db.py` in
this repository creates both: an empty database from the backend's own schema and migration
files, and a `.env` with Windows authentication. Run it from the backend folder with its
environment:

```
.venv\Scripts\python <path to this repository>\docs\scripts\setup_uc108_db.py --server "YOURPC\SQLEXPRESS"
.venv\Scripts\python -m uvicorn api.app:app --host 127.0.0.1 --port 8108
```

The database starts empty: upload a policy from the Policy and Procedure screens to see data.
Checks and Ask need a model key in that `.env` (`OPENROUTER_API_KEY`), which the script leaves
commented out. Browsing the regulatory library from New regulation check needs the promoted
library (the X2 library database or its web API), which a local crawler database does not
provide; see `docs/09-uc108-port.md`.

## 5. UC-15 (compliance analysis), port 8015, through the gateway on 8080

UC-15 differs from the other two: it answers only calls that carry the suite gateway's secret key,
and that key lives in the gateway, never in the browser. So `/uc15api` is proxied to the gateway
(`http://localhost:8080`, prefix kept), not to UC-15. The gateway checks the sign-in cookie with the
identity service, adds the key and who the person is, and forwards the call. Both need the identity
service from step 2.

From the `uc-15-requirements-and-activities` repository (its own `venv`, its `.env` with the model
key, and `config/uc15.yml` with the gateway header names; the gateway README's task 17):

```
venv\Scripts\python.exe -m uvicorn api.app:create_app --factory --host 127.0.0.1 --port 8015
```

From the `compliance-suite-gateway` repository (nginx for Windows, `gateway\secrets.conf` holding
UC-15's gateway key):

```
C:\tools\nginx\nginx.exe -p gateway -c nginx.conf
```

Stop the gateway with the same command plus `-s stop`. Sign in as an account with the `officer`
role to use the analysis screens.

Done on this laptop 2026-12-10, following the UC-15 developer's setup note: `.env`,
`config/uc15.yml` (the `api:` block with the gateway's header names and `analysis_roles: [officer]`)
and `config/llm.yml` copied from the examples; storage off and no model key, so every screen works
and an analysis stops at its first model step without spending anything. The key was made with
`python -m api.keys add suite-gateway gateway` and pasted into the gateway's `secrets.conf`; the
key is per machine, since UC-15 keeps only its hash. One laptop-specific step: Smart App Control
blocks the Rust build of `lingua-language-detector` 2.x that UC-15's requirements install, so the
venv holds the pure-Python 1.4.2 instead (`pip install "lingua-language-detector<2"`, then
`pip install -U regex` because 1.x pins an older regex than transformers needs; both import). The
check: signed in, `GET /uc15api/v1/analyses` answers 200 and `/v1/options` lists the models.
Storage was then turned on the same day, following the developer's database note: there is no
shared UC-15 database yet, so each machine makes its own. `.env` points at the local SQL Server
(`MSSQL_SERVER=localhost\SQLEXPRESS`, `MSSQL_DATABASE=uc15`, ODBC Driver 18), `storage.enabled: true`
in `config/uc15.yml`, then `python -m storage.migrate --create-database` made the database and its
tables. The register routes answer 200 with empty lists until an analysis is run, which needs the
model key.

## 6. What the gateway changes (found 2026-12-09, first run with every prefix through it)

The gateway applies `compliance-suite-gateway/gateway/routes/*.yaml`: only listed routes, only with
the route's permission, and at most the route's requests per minute per sign-in (UC-2 default 60,
burst 30). Three things in this front end were built against the services directly and show up now:

1. **Rate limit.** The Compliance Library landing page asks one count per regulator (44 calls), and
   Library Details follows with the folder and document calls. Together they pass 60 a minute and
   the gateway answers 429 to the rest, so a folder can open empty. **Fixed the same day:** the
   landing takes the country totals from its one `GET /regulations?limit=1` and no longer counts
   per regulator; the tile shows the regulator's name and crawler mark only.
2. **Service Health probes.** `/crawlerapi/health` and `/policyapi/health` are not routed by the
   gateway (404). The UC-2 route it offers an administrator is `/metrics` (`SUITE.HEALTH:VIEW`);
   UC-108 has no such route yet. **Fixed the same day:** the UC-2 card probes `/crawlerapi/metrics`;
   the UC-108 card says the gateway lists no health route and stays "degraded" until the gateway
   owner adds one. The `admin` role holds only `SUITE.*`, `UC2.SCHEDULER:VIEW` and `UC15.SERVICE:EDIT`,
   so it cannot open any module screen through the gateway; demo with the dual-role account.
3. **Pending counts for an officer.** The Overview and the Update Queue read `/metrics` for the
   number of changes awaiting review; the gateway allows it only with `SUITE.HEALTH:VIEW`, which
   the `officer` role lacks, so those tiles showed "—". **Fixed the same day:** both pages sum the
   pending counts each run carries in `GET /runs` (`utils/pending.ts`); no UC-2 change needed.

## 7. Check

Sign in at `http://localhost:4200` as the account from step 2. Administration, Service Health
shows three green cards. Then follow the check lists at the end of docs/08, 09 and 10.

## 8. Deployment: the gateway serves the built app (decided 2026-12-10)

In deployment there is no dev server and no proxy. The gateway is the one entry point for the
browser, as in the suite's target architecture (front ends, API layer, services): it serves the
front end's built files from its `location /` (`gateway/nginx.conf`, `root www`,
`try_files $uri /index.html`, a placeholder page until the build is dropped in) and the app calls
`/auth`, `/crawlerapi`, `/policyapi` and `/uc15api` on the same origin, so the sign-in cookie
travels with every call and the gateway's checks apply exactly as in section 1.

To release a build:

```
npm ci
npm run build
```

Copy the contents of `dist/compliance-suite-frontend/browser/` (the folder that holds
`index.html`) into the gateway's `gateway/www/` and reload nginx (`nginx -s reload`). The
gateway's owner does that copy on the host; this repository ships nothing else for it. A new
build replaces the folder's contents; `try_files` sends every unknown path to `index.html`, which
is what the Angular router needs on a page refresh.

The gateway's `location /` adds a content-security policy (`default-src 'self'`, inline styles
allowed, images from the app and `data:` URLs, no framing by other sites). The app fits it: no
inline scripts in a production build, the document viewer's iframe uses `srcdoc` with an empty
sandbox, and external documents open in a new tab rather than in a frame. When the first build is
dropped in, open a regulation's Document tab and the browser console to confirm nothing is blocked.

The repository's own `nginx.conf` and `Dockerfile` remain for running the app on its own, with
each prefix forwarded by its upstream variable (docs/04). They are not used when the gateway
serves the app, and the gateway's body-size limits then apply directly.
