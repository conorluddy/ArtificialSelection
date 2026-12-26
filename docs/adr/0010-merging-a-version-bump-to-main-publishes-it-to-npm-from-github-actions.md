---
id: ADR-0010
title: Merging a version bump to main publishes it to npm from GitHub Actions
status: proposed
date: "2026-12-26"
prd: PRD-0001
---

# ADR-0010: Merging a version bump to main publishes it to npm from GitHub Actions

## Context

Versions were published by hand from a laptop after the bump was merged, so `main` and npm could disagree: 0.3.1 was merged and not published. Conor asked for every version bump to publish itself.

Publishing from CI needs permission to write to the package. A long-lived npm token stored as a repository secret can be stolen by any code a workflow runs, including a dependency's install script. npm also accepts trusted publishing: it checks a short-lived identity that GitHub issues to one named workflow, and no token is stored.

## Decision

`.github/workflows/publish.yml` publishes the package with npm trusted publishing.

- **When.** On a push to `main` that changes `package.json`, it asks the registry whether that version exists and publishes only if it does not. The registry is the record of what is published, so running the workflow again is safe, and a failed publish is retried by running it by hand.
- **What is checked first.** `pnpm check`, `pnpm test` and the build. The same job runs on a pull request that changes `package.json`, without publishing. The browser journeys stay a local step (`pnpm e2e`), because one of them asserts a 100 ms response that a shared runner may miss.
- **Who may publish.** One job builds and packs the tarball. A second, which alone can ask for the npm identity, downloads that tarball and publishes it. It installs no dependency and runs no repository code.
- A version is still bumped by a person, in a pull request. Nothing chooses the number.

## Consequences

- Merging a bump is releasing it. A published version cannot be replaced, only followed by another.
- npm holds a setting outside this repository: the trusted publisher names `conorluddy/ArtificialSelection` and `publish.yml`. Renaming either stops publishing until it is set up again.
- `repository.url` in `package.json` has to match the GitHub repository exactly, capitals included, or npm refuses the publish.
- Published versions carry provenance: npm shows which commit and workflow built them.
- Whoever can merge to `main` can publish.
- A pre-release version such as `1.0.0-beta.1` needs a dist-tag, which the workflow does not pass, so npm refuses it.
