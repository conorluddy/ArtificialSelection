---
id: PRD-0002
title: get_feedback shows the agent what was marked
status: draft
date: "2026-12-21"
---

# PRD-0002: get_feedback shows the agent what was marked

<!-- status: draft | approved | shipped | abandoned -->

## Problem

When a person marks a region and writes "this feels cramped", the agent receives a rectangle in pixels and the note. To see what the note is about it has to open the variant image and work out what sits inside those coordinates, or crop the image with its own tools. Agents skip that step, or get it slightly wrong, and then act on a guess about which detail was meant. The person did the precise part of the work by drawing the region; the tool hands the agent the imprecise half.

## Goals

- An agent reading feedback sees each marked detail as the person saw it, without doing image work of its own.
- Feedback stays usable on every host at default settings: no result too large to return, no call slower than the wait limits in ADR-0004.
- A person installing with `npx` notices no difference in install time or reliability.

## Non-goals

- Describing or analysing the region. The tool still never calls a model; it only cuts the image.
- Crops on the review page. It already draws them.
- Returning whole variant images. The agent has those on disk.

## Open questions

- **Inline or as files.** Return each crop as an image in the tool result, or write crops into the round folder and return their paths. Inline is immediate but counts against host output limits (Claude Code truncates tool output at 25,000 tokens by default; how images count is not yet checked). Files cost the agent a read each but have no size ceiling and are kept with the session.
- **Which image library.** Cropping needs decoding and encoding PNG, JPEG and WebP. A native library is fast and complete but adds a platform-specific download to every `npx` start; pure JavaScript decoders are small but slower and cover WebP poorly. This is an ADR.
- **On by default or on request.** Always include crops, or only when `get_feedback` is called with an argument asking for them.

## Requirements

1. When `get_feedback` returns a judged round, the result MUST give the agent one crop per marked region, each tied to its region ID.
2. Each crop MUST show the region the person drew with a margin of context around it [ASSUMPTION: 10% of the region's longer side, confirm], clipped to the image.
3. A crop MUST be at most 1,024 px on its longer side [ASSUMPTION: confirm]; a larger region is scaled down.
4. If a round has more regions than fit the result limit, then the server MUST return crops for as many as fit, say which were left out, and still return every judgment.
5. If a variant image cannot be read or cropped, then `get_feedback` MUST still return the judgments and MUST say which crops are missing and why.
6. Producing crops MUST NOT make a `get_feedback` call that has judgments to return take more than 5 seconds [ASSUMPTION: confirm] for a round of 12 variants and 30 regions.
7. The published package MUST still start with `npx` on macOS, Linux and Windows with no build tools installed.

## Success criteria

- In the end-to-end test, the agent receives a crop for the region the person marked, and its pixels match that area of the variant.
- A fresh `npx` start from an empty cache stays under Codex's 10-second start-up limit.
- In a real session, the agent's next round changes the marked detail without the person having to explain where it was.
