# 01. Strip the platform

Date: 2026-11-27. Goal: keep the System X2 shell and the UC-02 module, remove everything that
only worked with System X2 services.

## Why

The repository started as a copy of the UC-108 front end, which is the whole System X2 platform
front end with a policy module added. Its login, menu, permissions and most feature folders talk
to platform services (Identity, Configuration, Register, Workflow, and so on) that this system does
not have. Keeping them meant either running a mock in the browser or carrying dead code.

## What was removed

| Removed | Why it existed |
|---|---|
| `src/app/features/actionplan`, `configuration`, `dynamicfieldsform`, `incidentmanagementandlossdata`, `qna`, `rcsa`, `workflow` | platform modules, each against a platform service |
| `src/app/pages/dashboard`, `src/app/pages/service` | platform demo dashboard and its sample data service |
| `src/app/pages/auth/components/ssoreturn` | return leg of the platform SAML login |
| `src/app/core/encryption` | RSA and AES helpers for the platform password exchange |
| `src/app/core/models/DynamicField.model.ts`, `src/app/core/utils` | dynamic form fields of the platform |
| `core/services/permission.service.ts`, `field-rights.service.ts`, `config-right.directive.ts`, `config-screen-context.service.ts`, `auth.service.ts`, `localstorageshared.service.ts` | platform permissions, field rights and the Identity session check |
| `core/guards/config-right.guard.ts`, `config-screen-close.guard.ts` | platform configuration screens |
| `core/interceptors/token-refresh.interceptor.ts`, `config-audit.interceptor.ts`, `local-mock.interceptor.ts` | platform cookie refresh, platform audit header, and the browser mock of the platform |
| `src/app/shared/components/record-preview-dialog`, `hex-colorpicker`, `src/app/shared/pipes` | depended on the removed modules |
| `src/app/types` | type stubs for the removed chart and graph libraries |
| `public/config/uploader-services.json`, `public/demo` | platform upload targets and demo data |

## What was kept and why

- `src/app/layout/` and `src/assets/layout/`: the look. Not edited.
- `core/services/login.service.ts`, `current-user.service.ts`, `idle.service.ts`,
  `core/components/idle-warning.component.ts`: the layout imports these by name. They were
  rewritten (`docs/02`) with the same names and public members so the layout stays untouched.
- `core/services/errorhandler.service.ts` and `core/interceptors/globalinterceptor.interceptor.ts`:
  the error toast; the interceptor was trimmed (`docs/04`).
- `src/app/shared/components/stat-card`, `export-button`: no platform imports; useful later.
- `src/app/features/regulatory-library/`: the UC-02 module, untouched.

## How it was done

Delete the folders and files above, run `npm run build`, and fix every import the compiler
reports. The build was clean once the files in `docs/02` to `docs/05` were in place; nothing in the
UC-02 module or the layout referenced the removed code.

## Left for later

- `package.json` still lists packages only the removed modules used (apexcharts, chart.js,
  cytoscape, crypto-js, ng-apexcharts). Removing them changes the lock file, so it is done in a
  separate pull request with `npm install`.
- `src/app/shared/components/export-button` still documents a platform API path in its comment;
  it is rewritten when the first export is built.

## Check

```
npm run build
```

Finishes with "Application bundle generation complete". The only warnings are the initial bundle
budget (about 1.1 MB against a 1 MB warning line) and the preloading stylesheet path, both carried
over from the template.
