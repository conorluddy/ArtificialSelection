---
id: PRD-0014
title: "See and add a session's references at any time"
status: draft
date: "2026-12-29"
---

# PRD-0014: See and add a session's references at any time

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A session's references are what the agent was told to aim at: a logo that must appear unaltered, an example whose type the person likes, the pack chosen in an earlier session. The review page shows them in full, with the person's note beside each, on one screen only: the one a session opens on before its first round exists. Once round 1 arrives that screen redirects to the contact sheet, where the references shrink to a strip of small thumbnails whose notes show only on hover. From round 1 onward the person judging "is this closer to what I asked for?" cannot open what they asked for at a readable size, and nobody watching over their shoulder can see it at all.

The person also cannot add one. `add_reference` is an agent tool that takes a file path, so a reference reaches the session only by leaving the page, handing the agent a file in chat, and trusting it to record the right words. Three things follow. An image shown to the agent before the session was opened is often never added. A variant the person wants carried forward ("this bag, for the label rounds") is re-added by path, and the record says only that it was a file, not which round and variant it was. And a session meant to start from a strong, stated taste has no place where that taste is laid out before the first round.

PRD-0013 lets the person attach an image to one region's note. That is a pointer for one judgment. This is the other half: the session-wide references, visible and addable throughout.

## Goals

- At any point in a session, the person can see every reference at a readable size, with their own note, where it came from and since when the agent has had it.
- The person can add a reference from the page, and turn a variant into one, without going through chat.
- The agent learns about a reference added mid-session before it renders the next round.
- What the person showed the agent before the session opened ends up in the session.

## Non-goals

- A library shared across sessions. A later PRD is intended; this one is one session.
- Marking a region on a reference with a note ("this type, not this colour"). A later PRD is intended; it reuses the region tool and changes what the agent is sent.
- Attaching an image to a single judgment. PRD-0013 covers it, and its images stay out of `references/`.
- Tracing which variant drew on which reference.
- Fetching a reference from a web address.
- Previewing references that are not images. A font or a palette file is listed by name.

## Open questions

- **Removing a reference.** Options: (a) no removal in this PRD; (b) delete the file and its record; (c) retire it, so it stays in the folder and on the page, marked as no longer in use, and the agent is told to stop following it. Recommended: (c), because earlier rounds were made with it and the session should still explain them.
- **Changing a reference's role from the page.** `fixed` means it appears unaltered in every variant. Options: (a) role is chosen when adding and only the agent can change it later, as now; (b) the person can switch it at any time and it applies from the next round. Recommended: (b).
- **Whether this page also shows the brief.** The direction, the required copy and the canvas become unreachable at the same moment the references do. Options: (a) references only; (b) one page, "Brief and references". Recommended: (b), read-only for the brief.
- **A variant from another session.** Options: (a) the page offers variants of this session only, and the agent adds one from another session by path, as it does today; (b) the page can browse other sessions under the same root. Recommended: (a); requirement 9 already records where such a file came from.

## Requirements

Seeing them:

1. Every screen of a session MUST carry a link to its References page in the header, beside Categories, showing how many references the session has.
2. The References page MUST list every reference of the session, the `fixed` ones apart from the `guide` ones, each with its image, the person's note in full, the date it was added and where it came from.
3. For each reference the page MUST say which round was the first to be started after it was added, or that no round has been started since.
4. The person MUST be able to open a reference at Fit and at 100%, as a variant is opened on the inspect screen, and return to the list with its scroll position kept.
5. A reference whose file is not a PNG, JPEG or WebP MUST be listed with its file name, note and role, and no preview.
6. The strip of thumbnails on the contact sheet MUST link each thumbnail to that reference on the References page.

Adding them:

7. The References page MUST let the person add an image in three ways: dropping a file on the page, pasting from the clipboard, and choosing a file with a labelled button. Before it is saved the person MUST be able to give it a role, `guide` by default, and a note.
8. The inspect screen and the contact sheet MUST offer "Use as reference" for a variant, which adds that variant's image to the session's references with the role and note the person gives.
9. Each reference MUST record how it arrived: a file the agent was given, an image added on the page, or a variant. For a variant it MUST record the session, round and variant. When the agent adds a file that is a variant of any session under the same root, the server MUST record it as that variant.
10. The person MUST be able to edit a reference's note on the page at any time. The note MUST be stored as typed.
11. A reference added on the page MUST be limited to PNG, JPEG and WebP of at most 10 MB, as in PRD-0013. If a file is refused, then the page MUST say why and the session folder MUST be unchanged.
12. Adding an image whose content is already a reference of the session MUST store nothing new and MUST show the person the existing one.
13. Adding or editing a reference MUST be allowed whatever the status of the rounds, including after a round is `judged`. It MUST NOT change any round's files.

What the agent is told:

14. `start_round` and `get_feedback` MUST list the references added, and those whose note or role changed, since the previous round was started, each with its absolute path, role, note and how it arrived.
15. The server's guidance MUST tell the agent to open each such reference before rendering the next round, and that a reference added during a session ranks with the references given at the start.
16. The server's guidance MUST tell the agent, when it opens a session, to add every image file the person has shown it so far in the conversation, with the person's own words about it as the note, and to tell the person when something they showed is not a file it can add.

Keeping what exists working:

17. A session folder written at contract 1.3.0 or earlier MUST stay valid, and its references MUST show as files the agent was given.
18. The References page MUST be usable with the keyboard alone, and each control MUST have an accessible name.
19. On the project site, which has no server, the References page MUST show the session's references, and a reference added there MUST stay in the tab.
20. The record of how a reference arrived changes the contract, so an ADR for this PRD MUST record its shape and the contract version before code.

## Success criteria

- Open a session that is on round 3, follow References from the header of the contact sheet and of the inspect screen: every reference is there at a readable size with its note, and each says which round first had it.
- Drop an image on the page, give it the note "the type from this, not the colour", reload: it is listed as added on the page. Start the next round: the tool result names it with its path and note.
- On the inspect screen of R2 V-03, choose "Use as reference": the page lists it as that round and variant, and the image file is identical to the variant's.
- Add the same image twice, then a PDF and an 11 MB photo: one reference is stored, the other two are refused with a reason, and the session folder is otherwise unchanged.
- Open the demo session, written before this change: it validates, and its references show with their notes.
- Add a reference after a round is `judged`: the round's files are unchanged.
