"""Local set-up for the UC-108 policy API: an empty SQL Server database from the backend's own
schema and migration files, and a .env that points the API at it (Windows authentication).

Run from the policy backend folder with its own environment, for example:
    .venv\\Scripts\\python <front end repo>\\docs\\scripts\\setup_uc108_db.py --server "YOURPC\\SQLEXPRESS"

Options:
    --server    SQL Server instance (required)
    --database  name of the database to create (default uc108)
    --backend   the policy backend folder (default: the current folder)
    --driver    ODBC driver name (default "ODBC Driver 17 for SQL Server")
Re-runnable: an existing database or .env is left as it is. Nothing tracked by git is written.
"""
import argparse
import os
import sys

import pyodbc

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("--server", required=True)
parser.add_argument("--database", default="uc108")
parser.add_argument("--backend", default=os.getcwd())
parser.add_argument("--driver", default="ODBC Driver 17 for SQL Server")
args = parser.parse_args()

backend = os.path.abspath(args.backend)
schema = os.path.join(backend, "db", "schema_sqlserver.sql")
migrations = os.path.join(backend, "db", "migrations")
if not os.path.exists(schema) or not os.path.isdir(migrations):
    sys.exit(f"{backend} is not the policy backend folder (db/schema_sqlserver.sql not found)")


def connect(database):
    return pyodbc.connect(
        f"DRIVER={{{args.driver}}};SERVER={args.server};DATABASE={database};Trusted_Connection=yes;TrustServerCertificate=yes",
        autocommit=True,
        timeout=10,
    )


def batches(sql):
    """Split a script on GO lines; drop batches that are only comments."""
    out, current = [], []
    for line in sql.splitlines():
        if line.strip().upper() == "GO":
            out.append("\n".join(current))
            current = []
        else:
            current.append(line)
    out.append("\n".join(current))
    return [b for b in out if any(l.strip() and not l.strip().startswith("--") for l in b.splitlines())]


# 1. database
master = connect("master")
if master.cursor().execute("SELECT 1 FROM sys.databases WHERE name = ?", args.database).fetchone():
    print(f"database {args.database} already exists; schema and migrations not applied")
else:
    master.cursor().execute(f"CREATE DATABASE [{args.database}]")
    print(f"database {args.database} created")
    conn = connect(args.database)
    files = [schema] + [os.path.join(migrations, f) for f in sorted(os.listdir(migrations)) if f.endswith(".sql")]
    for path in files:
        for batch in batches(open(path, encoding="utf-8-sig").read()):
            try:
                conn.cursor().execute(batch)
            except pyodbc.Error as e:
                # the first migrations add columns the current schema file already has
                print(f"  {os.path.basename(path)}: {str(e)[:140]}")
        print("applied", os.path.basename(path))
    conn.close()
master.close()

# 2. .env
env_path = os.path.join(backend, ".env")
if os.path.exists(env_path):
    print(".env already exists; left as it is")
else:
    with open(env_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "# Local run: Windows authentication to the local SQL Server.\n"
            f"MSSQL_SERVER={args.server}\n"
            f"MSSQL_DATABASE={args.database}\n"
            f"MSSQL_DRIVER={{{args.driver}}}\n"
            "MSSQL_TRUST_CERT=yes\n"
            "# OPENROUTER_API_KEY=   (needed only to run checks and Ask)\n"
        )
    print(".env written")
print("done")
