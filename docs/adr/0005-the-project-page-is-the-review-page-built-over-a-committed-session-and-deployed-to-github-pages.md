---
id: ADR-0005
title: The project page is the review page built over a committed session and deployed to GitHub Pages
status: accepted
date: "2026-12-19"
prd: PRD-0001
---

# ADR-0005: The project page is the review page built over a committed session and deployed to GitHub Pages

## Context

Conor asked for the repository's GitHub Pages site to be the review page itself, showing the first real round an agent rendered through the published package (five launch posters for the tool). The review page normally depends on the local server: it reads sessions from `/__selection/...`, listens for change events, and writes judgments back. GitHub Pages serves files only, under a sub-path (`/artificialselection/`), with no fallback for addresses that are not files.

## Decision

The site is the same app, built a second way (`pnpm build:pages`), not a separate page.

- The session lives in the repository as an ordinary session folder, `site/sessions/launch-poster/`. `scripts/exportSiteSessions.ts` validates it with the real reader and writes one `demo/sessions.json` plus the images into the build.
- In that build the app uses `staticSessionClient`: the in-memory server the tests already use, loaded from that file. A visitor can mark, rate and send; it lasts as long as the tab and nothing is written or sent. A notice under the top bar says so.
- Addresses go through a base path taken from the build, and `404.html` is a copy of `index.html`, so links into a screen open.
- `.github/workflows/pages.yml` builds and deploys on pushes to `main` that touch the app, the session core, the site folder or the scripts.

The package published to npm is unchanged: the site is built into `site/dist`, outside the `dist/` folder the package ships, and the static client is not selected in the normal build.

## Consequences

- The site cannot drift from the product: it is the product's page, and `e2e/projectSite.spec.ts` drives it served the way Pages serves it.
- The in-memory server is now shipped code, not only a test helper, so it has to keep matching the real server's answers and refusals.
- The router has to respect a base path everywhere it reads or writes an address.
- Showing a different session means committing another folder under `site/sessions/` and changing `VITE_LANDING_SESSION` in `app/.env.pages`.
- A second workflow runs on `main`. It needs GitHub Pages set to deploy from Actions.
- A deep link is answered with status 404 and the page, which is how Pages works; search engines may not index inner screens.
