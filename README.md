# Artificial Selection

<img width="1512" height="827" alt="Screenshot 2026-12-19 at 23 36 11" src="https://github.com/user-attachments/assets/cf86485f-d8c3-4f8a-ba51-cd2567e2140c" />


A local MCP server where a person and an agent iterate on static designs (posters, cards, title stills) in rounds. The agent renders image variants with whatever tools it likes. The person opens a local web page, marks regions, rates them 1 to 5, writes notes and presses **Send to agent**. The agent reads those judgments and renders the next round in response.

It renders nothing itself and never calls a model. It is the review surface and the bookkeeping between the two.

**Try the review page:** https://conorluddy.github.io/artificialselection/ is the page itself, showing a real first round an agent rendered through this package. Marks and ratings there stay in your browser tab.

Status: 0.5.0.

## Install

The server runs on your machine over stdio and serves the review page on `127.0.0.1`. Node 22 or later.

**Claude Code**, from the project you want sessions kept in:

```sh
claude mcp add --transport stdio artificialselection -- npx -y artificialselection
```

**Codex**:

```sh
codex mcp add artificialselection -- npx -y artificialselection
```

or in `~/.codex/config.toml`:

```toml
[mcp_servers.artificialselection]
command = "npx"
args = ["-y", "artificialselection", "--root", "/path/to/project"]
```

**From this checkout**: `pnpm install && pnpm build`, then use `node /absolute/path/to/dist/bin.js` in place of `npx -y artificialselection`.

Then ask the agent for design directions: "Open a design session for a launch poster, 1080 by 1350, with the copy …".

### Where sessions are kept

Sessions live in `<root>/selection/<session>/`. The root is, in order:

1. `--root <dir>` after the command,
2. the `ARTIFICIAL_SELECTION_ROOT` environment variable,
3. the directory the host started the server in.

Desktop hosts start servers with no project directory. If the root is not a directory or not writable, or no root was set and the server was started in the filesystem root, every tool answers with `STUDIO_ROOT_UNUSABLE` and how to set it. With Claude Code, pass it as `--env ARTIFICIAL_SELECTION_ROOT=/path/to/project` before the server name.

### Port

The review page prefers port 5274 (`--port` or `ARTIFICIAL_SELECTION_PORT` to change it) and takes a free port when that one is busy, since each agent session starts its own server. `open_session` returns the real URL. The server ends when the agent session ends; the page then shows saves failing with a retry, and reopening the session picks up from the files.

## The loop

| Tool | Does |
| --- | --- |
| `open_session` | Creates a session from a brief (title, direction, required copy, canvas size and, optionally, `max_variants`), or reopens one by name. Returns the folder, the review URL, the person's categories and where the session stands. |
| `add_reference` | Copies a file the person gave into the session with a role (`fixed` or `guide`) and their note, verbatim. The same content is one reference; a path that is a variant's image is recorded as that variant. A note or role the person set on the review page is kept, and a reference they retired stays retired. |
| `start_round` | Opens the next round. Returns the folder for its images, the canvas size, the limit on variants, the person's categories with their guidance, `references` (every reference in use, each `new`, `changed` or `unchanged` since the round before), `references_retired`, and `previous_direction`: how widely the person asked this round to explore. Refused until the last round is judged. |
| `add_variant` | Registers one rendered image: checks it is a PNG, JPEG or WebP at the canvas size, copies it in if needed, and writes its record. |
| `ready_round` | Validates the round and hands it to the person, with a summary of what changed and why. |
| `get_feedback` | Returns the person's judgments, a crop of each region they marked, the path of each image they attached to a note, `references_changed` (the references they added, changed or retired while the round was open), `flags` (the whole designs they picked or rejected), `next_direction` (Wild, Explore, Refine, Polish or none, chosen when they sent the round) and the rules for acting on them; or `pending`. |
| `list_sessions` | Sessions under the root with their latest round and status. |

Errors are `{ code, message, retryable }`, and the message says what to do next.

A round holds 1 to 12 variants unless the brief sets `max_variants` (1 to 100). Each round keeps the limit the brief had when it started, and `ready_round` refuses a round outside it. A session holds at most 99 rounds.

There is no skill. The procedure reaches the agent where it is needed: the loop in the server's instructions, what each tool is for and when to call it in its description, round-size guidance and pre-ready checks in the result of `start_round`, and the rules for turning judgments into the next round in the result of `get_feedback`. The `start_round` guidance also covers how to make variants that can be remade and read (named fonts, measured text, kept source, accounted-for assets); it describes method and leaves the choice of renderer to the agent. The text is in `src/mcp/guidance.ts`.

## The session folder

All state is plain files that can be committed. Nothing lives only in memory.

```
<root>/selection/<session>/
  brief.json                       what every round is judged against
  categories.json                  the person's categories, in their order; absent until they change the defaults
  references/references.json       the reference files, with role, sha256, the person's note, how each arrived
                                   and whether it is retired (written by add_reference and the review page)
  rounds/<NN>/round.json           rendering → ready → judged, never backwards; the agent's summary
  rounds/<NN>/variants/<id>.json   how a variant was made and which judgments it responds to, beside its image
  rounds/<NN>/judgments.json       the person's regions, ratings, notes and pick/reject flags; locked once the round is sent
  rounds/<NN>/attachments/<sha256>.<png|jpg|webp>
                                   an image the person attached to a note, cited by its judgment; locked with the round
  rounds/<NN>/crops/<name>.png     a crop of each marked region, made by get_feedback; safe to delete
```

Every write validates the whole session afterwards and restores the files if it broke a rule. A damaged folder is reported with the file, the place in it and a suggested fix, on the review page and from the tools. The record shapes are Zod schemas in `src/session/records.ts`; the rules that span files are in `src/session/sessionCheck.ts`. This is contract version 1.5.0. 1.1.0 added `categories.json` (ADR-0006) and 1.2.0 added `next_direction` to a judged `round.json` (ADR-0008): how widely the person asked the next round to explore, or `null`. 1.3.0 added `flags` to `judgments.json` (ADR-0009): the person's pick or reject on a whole variant, made with P and X on the contact sheet or while inspecting a variant. 1.4.0 added `attachments` to a judgment and the round's `attachments/` folder (ADR-0011). 1.5.0 added to a reference how it arrived, when it last changed, whether it is retired and what the person set on the page (ADR-0012). Any earlier 1.x folder opens unchanged: a judged round without `next_direction` has no direction, a `judgments.json` without `flags` has none, a judgment without `attachments` has none, and a reference without the 1.5.0 fields is a file the agent was given, in use. It makes no promise of reading session folders from the harness it came from.

`get_feedback` cuts a crop of each region the person marked, so the agent sees the detail instead of working it out from coordinates: the region plus a margin of a quarter of its longer side, at most 1,024 px, as `crops/m03-v01.png` for mark M-03 on variant `v01`. Crops are derived files, not records: delete them and the next `get_feedback` makes them again. A crop that cannot be made is listed with the reason and never holds back the judgments (ADR-0007).

A note in the region popover can carry up to four reference images: paste one from the clipboard, drop a file on a category's row, or choose one with `+ IMAGE`. Each is a PNG, JPEG or WebP of at most 10 MB, stored under the sha256 of its bytes, so the same image is stored once and a changed file is caught by the session check. A judgment cites its images as `attachments: [{ file, width_px, height_px }]`, and `get_feedback` adds each one's absolute path so the agent can open it. Unlike a crop, an attachment is a record: deleting one a judgment cites makes the session invalid. Files that no judgment cites are removed when the round is sent. A note can also carry an exact colour: the swatch on a note field opens the browser's colour picker and writes the choice into the note as a hex code, which the agent is told to use as written.

The Brief and references page, linked from the header of every screen of a session, shows the brief and every reference in full: its note, when and how it arrived, and which round first had it. The person adds an image there by dropping, pasting or choosing it (PNG, JPEG or WebP, at most 10 MB), edits its note, switches it between `fixed` and `guide`, and retires or restores it, whatever the rounds' status. A retired reference keeps its file and its record, and the agent is told to stop following it. Changes apply from the next round. "Use as reference", on the inspect screen and for the selected design on the contact sheet, makes a variant a reference: the file is a copy of the variant's image, and the record names its round and variant.

Only the review page writes `categories.json`; the agent reads the list from `open_session` and `start_round` and never edits it. Each judgment carries its own snapshot of its category, so a later edit does not rewrite a judged round. A list that a page from before contract 1.1.0 kept in the browser's local storage is shown until the folder has its own, and is written to the folder on the next category change.

## Waiting for the person

A review takes minutes, and hosts differ in how long a tool call may run. Checked on 2026-12-19, from each host's own documentation unless marked:

| Host | Limit |
| --- | --- |
| Codex | `tool_timeout_sec` defaults to 60 s. Whether progress notifications extend it is not documented. |
| Claude Code | No per-request timer for stdio servers (`MCP_TOOL_TIMEOUT` defaults to about 28 hours). A call with no response or progress for 30 minutes is aborted (`CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT`), and one still running after 2 minutes moves to the background (`CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS`). |
| Claude Desktop | Not documented. User reports describe a cut-off near 60 s, which matches the MCP SDK's default request timeout. |
| MCP specification 2026-07-28 | A client may reset its timeout on a progress notification but need not. Long-running tasks are an extension, marked experimental in the TypeScript SDK, with host support not established. |

So `get_feedback` takes `wait_seconds`, default 25 and at most 50. If the person sends the round in that time it returns the judgments. Otherwise it returns `status: "pending"`, which is a normal answer: the agent calls again, or stops and waits for the person to say they have sent it. While waiting it sends a progress notification every 10 seconds when the client asked for progress. These values hold on all three hosts without anyone changing a setting. The decision is ADR-0004; revisit it if Codex's default changes or task support becomes common.

## Development

```sh
pnpm install
pnpm verify     # Biome, TypeScript, unit tests, build
pnpm e2e        # builds the package and the project site, then runs the three journeys under e2e/ in a real browser
pnpm dev        # the review page on Vite against a temporary copy of the demo session: open /?demo
pnpm build:pages  # the project site: the review page with no server, over the session in site/sessions/
```

`pnpm e2e` needs Playwright's Chromium once: `pnpm exec playwright install chromium`.

```
src/session/   records and schemas, round lifecycle, cross-file checks, reading and writing the folder
src/server/    HTTP on 127.0.0.1: the built page, session endpoints, change events
src/mcp/       the seven tools and the guidance text, a thin adapter over src/session
src/root.ts    the sessions root and the port, from the command line, the environment or the working directory
src/product.ts the product's names, environment variables and default port
src/bin.ts     the one process: MCP over stdio plus the HTTP server
app/           the React review page (Vite), with its ui/ components and tokens
fixtures/      a two-round demo session (round 1 judged, round 2 ready)
site/          the session folder the project site shows
scripts/       the whatwhy CLI, the demo session server for `pnpm dev`, the site export and the token build
e2e/           the two-round journey over MCP, a keyboard cull of a hundred-variant round, and the project site served as GitHub Pages serves it
docs/          the PRDs and ADRs; `node scripts/whatwhy.mjs status`
```

`src/session` imports from neither `src/server` nor `src/mcp`, so a CLI or another wrapper can be added over it. The published package ships `dist/`, with the built page inside, and `NOTICE`.

To release, change `version` in `package.json` and the status line above in a pull request. Merging it publishes that version to npm (ADR-0010).

## Origin and what was left behind

This began as the design-review feature of a larger video and motion-graphics harness, where it was a React app, a local server, CLI commands and a skill. It is a fresh build of that one feature (see PRD-0001). Not carried over: the CLI and the skill, safe-zone checking (it needed the harness's lint package, typography rules and a headless browser), picking a variant into a video brief, inspiration-library references, and the design system's publishing machinery.

Licence: Apache-2.0.
