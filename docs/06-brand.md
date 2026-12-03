# 06. Brand images

Date: 2026-11-30. Goal: no Risk Nucleus logo anywhere in the standalone product.

## Before

The sidebar, the login page (header and footer) and the not-found page showed the Risk Nucleus
mark (`logo-{dark,light}-rn.png`) and wordmark (`appname-{dark,light}-rn.png`).

## After

| File | Purpose |
|---|---|
| `public/images/brand-mark-dark.png`, `brand-mark-light.png` | shield mark, 128 px square, transparent; `dark` is drawn for the light theme, `light` for the dark theme |
| `public/images/brand-name-dark.png`, `brand-name-light.png` | "Compliance Suite" wordmark, transparent |
| `src/app/layout/components/app.sidebar.ts` | image paths only; the two `<img>` elements and the `app-logo-small` / `app-logo-normal` wrappers are unchanged so the collapse animation in `src/assets/layout/_sidebar_*.scss` still applies |
| `src/app/pages/auth/components/login/login.component.html` | header and footer images |
| `src/app/pages/notfound/notfound.ts` | footer images |
| `public/favicon.ico` | browser-tab icon, written from `brand-mark-dark.png` at 16, 32 and 48 px (2026-12-02; it was still the Risk Nucleus "RN" icon) |

The four Risk Nucleus images were deleted.

The login page's left-hand picture (`public/images/pages/login2-onlight.jpg`, dark theme
`login-ondark.png`) is the System X2 template's own stock image, not a UC-108 asset. On 2026-12-02
the form and the footer were centred in the right-hand pane (fixed padding instead of 20 percent
of the viewport), so the page sits the same on any screen width.

## Decisions

- **Images, not text.** The sidebar styles animate `img` widths when the sidebar collapses. Keeping
  `<img>` elements means the layout styles are untouched; only the files behind them changed.
- **One edit in the layout folder.** The sidebar edit is two path strings. It is the only change
  to `src/app/layout/` so far and is recorded here so the rule "layout untouched" stays honest.
- **Replace the images when the client's brand arrives.** Overwrite the four files with the same
  names and sizes; no code changes.

## Check

1. `npm start`, open the login page: shield mark and "Compliance Suite" above the form and in the
   footer; no "RN" mark. The browser tab shows the shield (hard refresh once: browsers cache the
   old icon). The form is centred in the right-hand pane.
2. Sign in: the sidebar shows the mark and the name; collapse the sidebar (anchor button): only the
   mark shows.
3. Switch to the dark theme in the configurator: the light variants show on both pages.
4. Open `/does-not-exist`: the not-found page footer shows the new mark and name.
