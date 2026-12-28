# AGENTS.md

## This project

**Artificial Selection** (`artificialselection`): a local MCP server where a person and an agent iterate on static designs in rounds; the agent renders variants, the person marks, rates and notes them on a review page, and the agent reads those judgments.

- **Stack**: Node 22+, pnpm, TypeScript (strict, no `any`), Zod 4, the MCP TypeScript SDK v2, React 18 + Vite, Vitest, Playwright, Biome.
- **Layout**: `src/session` (the folder contract and every operation on it; imports nothing from the other two), `src/server` (HTTP on 127.0.0.1), `src/mcp` (tools and guidance text), `src/root.ts` (sessions root and port settings), `src/bin.ts` (the process), `app/` (the review page and its `ui/` components), `fixtures/demo-session`, `site/sessions` (the session the project site shows), `scripts/`, `docs/` (PRDs and ADRs), `e2e/`.
- **Test**: `pnpm verify` (Biome, tsc, unit tests, build), then `pnpm e2e` (builds the package and the project site, then runs three journeys in a real browser: two rounds over MCP, a keyboard cull of a hundred-variant round, and the project site). Tests sit beside the code; `src/**/testing.ts` and `app/src/session/testing.tsx` hold helpers.
- **Rules of the contract**: every write validates the whole session and restores the files if it broke a rule. Errors are `{ code, message, retryable }` with a message that says what to do next. stdout belongs to MCP: log to stderr.
- **Names**: the product's names are in `src/product.ts`. Session folders are `<root>/selection/<session>/`. Session and tool error codes keep the `STUDIO_` prefix. The exceptions are request-level: `INVALID_ARGUMENT` (a bad session name or request body), and `NOT_FOUND` and `METHOD_NOT_ALLOWED` from the HTTP API.
- README.md has install lines, the tool list, the session folder layout and what was found about host timeouts.

<!-- whatwhy:begin (managed by `whatwhy upgrade`; edits between the markers are overwritten) -->

## Process: PRD → ADRs → code

`whatwhy` below means `node scripts/whatwhy.mjs`. Start with `whatwhy status`:
open PRDs, accepted ADRs, and the specs this branch references. Then read only
what the work needs, with `whatwhy list` and
`whatwhy show <ID> [--section <name>]`.

Before writing code, work out which case applies:

| The work | Do first |
| --- | --- |
| is covered by a PRD or ADR | reference its ID |
| adds user-visible capability that no PRD covers | write a PRD |
| makes a choice that is expensive to reverse (a dependency, data model, protocol, build or deploy mechanism) | write an ADR |
| is none of these (a bug fix, a typo, a refactor within an existing decision) | state `no-spec: <reason>` |

The ID or reason goes in the branch name (`feature/prd-0001-user-accounts`), a
commit message (`feat: add sign-up form (PRD-0001)`) or the pull request.

Unsure whether a document is needed? Ask the human. Never write one only to
satisfy the check.

## Writing a document

- `whatwhy new adr|prd "<title>"` creates it: next number, frontmatter, index.
  Link an ADR to its PRD with `--prd <ID>`. Then fill in every section. Over
  one page usually means two documents.
- **ADRs** start as `proposed`. When a human has decided, run
  `whatwhy accept <ID>` or `whatwhy reject <ID>`. Once merged, an accepted ADR
  is frozen: never edit or delete it. To change the decision, run
  `whatwhy new adr "<title>" --supersedes <ID>`. To retire it, run
  `whatwhy deprecate <ID>`.
- **PRDs** stay editable. `whatwhy approve|ship|abandon <ID>` moves the status.
- Never edit an `id`, a number, a `status` or an `INDEX.md` by hand.
- **Nothing else is stored.** Plans and progress notes belong in the issue or
  pull request.

## The check

`whatwhy check` runs on every pull request, and on every commit once the hook
is on. `whatwhy doctor` says whether it is, and what else is not wired up.

| Rule | Requires | Default |
| --- | --- | --- |
| `structure` | valid filenames, frontmatter and sections; contiguous numbers; references that resolve; fresh indexes | error |
| `immutability` | merged ADRs past `proposed` are not edited, deleted or renamed | error |
| `traceability` | the change references a PRD or ADR, or states `no-spec: <reason>` | warn |
| `architecture` | a change to `architecturalPaths` comes with an ADR, or states `no-adr: <reason>` | warn |

Each finding says how to fix it, and `whatwhy check --fix` repairs the
mechanical ones. Fix the cause or give the reason; never use `--no-verify`.
Severities and `architecturalPaths` are set in `whatwhy.config.json`.

Every command takes `--json` and returns `{ data, changes[], warnings[] }`, or
`{ code, message, retryable }` on failure. Commands that write take
`--dry-run`.

## Conventions

- Never commit to `main`. Branch, then open a pull request.

<!-- whatwhy:end -->
