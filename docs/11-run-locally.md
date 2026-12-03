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

Node 20. `npm start` serves `http://localhost:4200` and proxies `/auth`, `/crawlerapi` and
`/policyapi` to the ports below (`proxy.conf.json`). Nothing in the front end needs a `.env`.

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

## 5. Check

Sign in at `http://localhost:4200` as the account from step 2. Administration, Service Health
shows three green cards. Then follow the check lists at the end of docs/08, 09 and 10.
