---
id: PRD-0012
title: Review animated variants
status: draft
date: "2026-12-24"
---

# PRD-0012: Review animated variants

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A person exploring a transition or an animation with an agent (how a panel opens, how a logo draws on, how a button answers a press) has the same problem PRD-0001 solved for stills: no shared surface, so every remark goes through chat and the agent guesses which moment of which version it is about. Artificial Selection cannot help today. The server's instructions tell the agent to stop when a brief needs motion, `add_variant` accepts only a PNG, JPEG or WebP, and a region, its crop and every screen assume one fixed frame. This came up on 2026-12-24, when a session for animation ideas in another project was refused. CSS animation is the useful first case: the agent can write it without a renderer, and the file it writes is the thing that would ship.

This is drafted for later. Most of its shape is still open, so the requirements below are only the ones that hold whichever way the questions are answered.

## Goals

- The person judges animated variants in rounds as they judge stills: watch each, mark what is wrong, rate it, note it and send.
- A judgment can point at a moment as well as a place, so the agent knows when the problem happens.
- Sessions for stills behave exactly as they do today.

## Non-goals

- Video files, GIFs and animation driven by JavaScript.
- Rendering or recording anything on the server. It still renders nothing itself (PRD-0001).
- Interactive prototypes: several screens, or motion that answers the person's own pointer or keys.
- Playing two variants in step in the compare view of PRD-0008. A later change to that view.
- Editing timing or easing on the review page.

## Open questions

- **What file a variant is.** (a) One SVG file with CSS inside, shown as an image, so nothing in it can run a script. (b) One HTML file with CSS inside, shown in a frame that blocks scripts and the network. (c) Both. HTML is closer to what ships in an app; SVG is simpler to show safely.
- **How a transition is started.** A CSS animation plays on load; a transition needs a change of state. (a) The agent writes every variant as an animation that plays on load. (b) The page changes a state the variant declares, such as a class, when the person presses play. (c) The variant reacts to hover or focus and the person triggers it by hand.
- **How much control the person has over time.** (a) Replay only. (b) Replay, pause and a slower speed. (c) Those and a scrubber. Pause and scrub mean the page controls the variant's clock, which limits the answer to the first question.
- **What a mark points at.** (a) A rectangle and one moment. (b) A rectangle and a span of time. (c) A moment or span with no rectangle. (d) The whole variant only.
- **What the agent gets back for a mark.** Today it gets a crop. (a) The time and the rectangle only; the agent has its own source. (b) Frames captured by the page when the person makes the mark. (c) Frames rendered by the server, which needs a browser the package does not have.
- **Whether a session can mix stills and animation.** (a) The brief says which kind the session is. (b) Each variant says which kind it is.
- **What the contact sheet shows.** (a) A still frame the agent supplies with each variant; the animation plays when the variant is focused or opened. (b) Every variant playing at once.
- **Whether a variant has a stated length and whether it loops.** (a) The agent states a duration and the page replays it on request. (b) The page loops every variant. (c) The agent chooses per variant.

## Requirements

1. A session for stills MUST behave as it does before this change: the same records are valid, the same files are accepted and the same screens are shown.
2. The server MUST accept an animated variant only in a session or round that allows one, and MUST refuse any other file with an error that names the formats it accepts there.
3. The server MUST refuse an animated variant that loads anything from outside its own file.
4. The review page MUST show an animated variant so that nothing in it can run a script, call the session's write endpoints or reach the network.
5. The review page MUST let the person start an animated variant again from its beginning, on the inspect screen and with the keyboard.
6. While the person's system asks for reduced motion, the review page MUST NOT play an animated variant until the person asks it to.
7. The review page MUST let the person rate, note and send a round of animated variants as it does a round of stills.
8. `get_feedback` MUST return, with each judgment made on an animated variant, when in the animation it applies, in milliseconds from the start, if the person gave a moment.
9. The guidance MUST stop telling the agent to refuse motion, and MUST tell it which formats a variant may be in and that each file must stand alone.
10. If an animated variant fails to load, then the review page MUST say so on that variant and offer to retry, and MUST leave the other variants usable.
11. The review page MUST show animated variants on the project site, which has no server.
12. The change to the session contract MUST be recorded in an ADR that states the contract version, before code.

## Success criteria

- An agent given a brief for a panel's opening transition renders a round of animated variants. The person replays each, marks the moment one overshoots, notes it and sends. The next round's variant for that judgment names it in `responds_to`, and the agent was given the moment.
- An animated variant that contains a script, or a link to a remote font, cannot make a request or change the session: it is refused or shown inert.
- The demo session and the end-to-end test for stills pass unchanged.
