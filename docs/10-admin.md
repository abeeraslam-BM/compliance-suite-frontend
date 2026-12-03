# 10. Administration: Users and Roles, Application Settings

Date: 2026-12-03. The Administration group is complete: Users and Roles runs against the
identity service, Application Settings says where each module's settings live, Service Health
(docs/08) probes the three services. Nothing inside a screen is hidden by permission yet
(decision of 2026-12-02); the route-level permissions stay as the gateway's route files have them.

## Where the data comes from

Administration has no backend of its own. Users and Roles reads and writes the identity service's
`/auth/admin` routes, which the gateway passes straight through and which check the caller's
permission themselves (`SUITE.USERS:VIEW` to read, `SUITE.USERS:EDIT` to change). The service
holds no settings routes; the only settings route in the suite is the policy API's `/settings`,
behind the ported Policy Configuration screen.

| Screen | Route | Backend routes | What it does |
|---|---|---|---|
| Users and Roles | `/admin/users` | `GET /auth/admin/users`, `POST /auth/admin/users`, `PATCH /auth/admin/users/{id}`, `PUT /auth/admin/users/{id}/roles`, `POST /auth/admin/users/{id}/password`, `GET /auth/admin/roles` | Tiles (users, active, locked, roles). Users tab: search, table with roles and status, the signed-in user marked; **New user** dialog (id, name, email, department, designation, password and confirm, roles); **Edit** dialog (details, active switch, Unlock when locked; only changed fields are sent); **Roles** dialog (multiselect); **Set password** dialog; **Deactivate / Activate** with confirmation. Roles tab: every role bundle with its permission codes grouped by module, read-only |
| Application Settings | `/admin/settings` | — | One card per settings area: Policy Compliance (editable, links to Policy Configuration), Regulatory Library (browser preference, links to Sync Configuration), Users and roles (links to Users and Roles), Services and connections (set per deployment in the proxy, links to Service Health) |

Files: `src/app/features/admin/users/users-roles.component.*`,
`src/app/features/admin/services/identity-admin.service.ts`,
`src/app/features/admin/settings/application-settings.component.*`, `admin.routes.ts`.

## What the identity service enforces, shown as its own words

The dialogs show the service's `detail` text under the form and stay open: a password outside
12 to 128 characters, a user id outside letters, digits, `. _ - @`, an unknown role key, a
change to the caller's own password or active flag (refused), removing or disabling the last
active Administrator (refused). The page does not repeat these rules client-side beyond the
password-confirm match, so the service stays the single source of them.

## Not offered, because the service has no route for it

Creating a role, renaming one, or changing which permissions a role holds. The README of the
gateway says the other role bundles (Reader, Compliance Reviewer, Content Manager, Auditor)
are added once management confirms them. The Roles tab says so in one line.

## Points for the gateway owner

- A refused self-action answers 403, which the session interceptor also treats as "no access"
  and reloads the profile; harmless, one extra toast. A 422 for those cases would read better.
- `PATCH` with an emptied text field stores NULL, so a cleared email cannot be told from one
  never set. Fine for now.

## Check

Identity service on 8090, `npm start`, sign in with an account holding `SUITE.USERS:VIEW` and
`SUITE.USERS:EDIT` (the first admin from the gateway README holds both).

1. Administration, Users and Roles: the tiles count the seeded accounts; your own row shows
   "you". New user with a 5-character password: the dialog shows the service's length message
   and stays open; with a 12-character one the toast names the new user and the list reloads.
2. Edit that user: change the department, save; the row updates. Roles: add Compliance Officer;
   the tag appears. Set password: works. Deactivate: confirmation, then Inactive; Activate it
   back.
3. Try Deactivate on yourself: the service refuses and the text says so.
4. Roles tab: expand Administrator and Compliance Officer; the codes match the gateway's seed.
5. Application Settings: four cards, each button opens the screen it names.
