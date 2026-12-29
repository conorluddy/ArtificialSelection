---
id: PRD-0014
title: "See and add a session's references at any time"
status: approved
date: "2026-12-29"
---

# PRD-0014: See and add a session's references at any time

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A session's references are what the agent was told to aim at: a logo that must appear unaltered, an example whose type the person likes, the pack chosen in an earlier session. The review page shows them in full, with the person's note beside each, on one screen only: the one a session opens on before its first round exists. Once round 1 arrives that screen redirects to the contact sheet, where the references shrink to a strip of small thumbnails whose notes show only on hover, and the brief (direction, required copy, canvas) is not shown at all. From round 1 onward the person judging "is this closer to what I asked for?" cannot open what they asked for at a readable size, and nobody watching over their shoulder can see it at all.

The person also cannot add one. `add_reference` is an agent tool that takes a file path, so a reference reaches the session only by leaving the page, handing the agent a file in chat, and trusting it to record the right words. Three things follow. An image shown to the agent before the session was opened is often never added. A variant the person wants carried forward ("this bag, for the label rounds") is re-added by path, and the record says only that it was a file, not which round and variant it was. And a session meant to start from a strong, stated taste has no place where that taste is laid out before the first round.

The agent has a gap of its own. `open_session` is the only tool that returns the references, so an agent that has lost its earlier context starts a round without them.

PRD-0013 lets the person attach an image to one region's note. That is a pointer for one judgment. This is the other half: the session-wide references, visible and addable throughout.

## Goals

- At any point in a session, the person can see the brief and every reference at a readable size, with their own note, where it came from and since when the agent has had it.
- The person can add a reference from the page, turn a variant into one, and retire one, without going through chat.
- The agent has every reference in use when it starts a round, and learns what changed mid-session before it renders the next one.
- What the person showed the agent before the session opened ends up in the session.

## Non-goals

- A library shared across sessions, and browsing another session's variants from the page. A later PRD is intended; this one is one session.
- Marking a region on a reference with a note ("this type, not this colour"). A later PRD is intended; it reuses the region tool and changes what the agent is sent.
- Attaching an image to a single judgment, and promoting such an image to a session reference. PRD-0013 covers the first, and its images stay out of `references/`.
- Keeping a variant in view as a benchmark. That is a survivor (PRD-0006): the person compares against it. A variant used as a reference is something the agent aims at. One variant can be both.
- Editing the brief. The page shows it read-only.
- Deleting a reference's file. A reference is retired, not deleted.
- A limit on how many references a session holds.
- Tracing which variant drew on which reference.
- Fetching a reference from a web address.
- Previewing references that are not images. A font or a palette file is listed by name.

## Open questions

None. Decided on 2026-12-29:

- **Removing a reference.** It is retired: it stays in the folder and on the page, marked as no longer in use, and the agent is told to stop following it. Earlier rounds were made with it and the session should still explain them. Only the person retires or restores one.
- **Changing a role.** The person can switch `fixed` and `guide` on the page at any time. It applies from the next round started.
- **The brief.** The page is "Brief and references", with the brief read-only above the references.
- **Variants from another session.** The page offers this session's variants only. The agent adds one from another session by path, and requirement 11 records which variant it was.
- **What the agent is told.** `start_round` returns every reference in use; `get_feedback` returns only what changed.
- **Whose note wins.** A note or role the person set on the page is never changed by `add_reference`.
- **Where the record lives.** How a reference arrived, when it last changed and whether it is retired change the contract, so an ADR for this PRD records the shape and the contract version before code. The contract is at 1.4.0 today.

## Requirements

Seeing them:

1. Every screen of a session MUST carry a link to its Brief and references page in the header, beside Categories, showing how many references are in use.
2. The page MUST show the brief's direction, required copy and canvas, read-only, above the references.
3. The page MUST list every reference of the session in three groups: `fixed`, `guide` and retired. Each MUST show its image, the person's note in full, the date it was added and how it arrived. A variant MUST be named by round and variant, such as R2 V-03, and link to it when it belongs to this session.
4. For each reference the page MUST say which round was the first to be started after it was added, or that no round has been started since.
5. The person MUST be able to open a reference at Fit and at 100%, as a variant is opened on the inspect screen, and return to the list with its scroll position kept.
6. A reference whose file is not a PNG, JPEG or WebP MUST be listed with its file name, note and role, and no preview.
7. The strip of thumbnails on the contact sheet MUST show the references in use only, and MUST link each thumbnail to that reference on the page.
8. The screen a session opens on before round 1 MUST offer the same adding and editing as the page.

Adding and changing them:

9. The page MUST let the person add an image in three ways: dropping a file on the page, pasting from the clipboard, and choosing a file with a labelled button. Before it is saved the person MUST be able to give it a role, `guide` by default, and a note.
10. The inspect screen and the contact sheet MUST offer "Use as reference" for a variant of this session, which adds that variant's image to the session's references with the role and note the person gives. The stored file MUST be identical to the variant's image.
11. Each reference MUST record how it arrived: a file the agent was given, an image added on the page, or a variant. For a variant it MUST record the session, round and variant. When the path given to `add_reference` is the image of a registered variant of any session under the same root, the server MUST record it as that variant. The match is by path, not by content.
12. The person MUST be able to edit a reference's note and switch its role on the page at any time. The note MUST be stored as typed, and an emptied note MUST be stored as no note.
13. The person MUST be able to retire a reference and to restore a retired one. Retiring MUST keep the file and the record.
14. A reference added on the page MUST be limited to PNG, JPEG and WebP of at most 10 MB, as in PRD-0013. If a file is refused, then the page MUST say why and the session folder MUST be unchanged.
15. Adding an image whose content is already a reference of the session, by any of the three routes, MUST store nothing new. On the page it MUST show the person the existing one, and offer to restore it if it is retired.
16. `add_reference` MUST NOT change a note or a role the person set on the page, and MUST NOT restore a retired reference. In each case its result MUST return the reference as it stands and say what was kept and why. It MAY still set a note where there is none.
17. Adding, editing, retiring and restoring MUST be allowed whatever the status of the rounds, including while one is `rendering` and after one is `judged`. They MUST NOT change any round's files.

What the agent is told:

18. `start_round` MUST return every reference in use, each with its absolute path, role, note, how it arrived, and whether it is new, changed or unchanged since the latest earlier round was started. It MUST also name the references retired since then. In round 1 every reference is new.
19. `get_feedback`, when the round is judged, MUST list the references added, changed or retired since the round it reports on was started, with the same fields. Changed means a different note or role, or restored.
20. The server's guidance MUST tell the agent to open each new or changed reference before rendering the next round, that a reference added during a session ranks with those given at the start, that a role change applies from the next round, and that a retired reference is no longer followed and MUST NOT be added again.
21. The server's guidance MUST tell the agent, when it opens a session, to add every image file the person has shown it so far in the conversation, with the person's own words about it as the note. For something they showed that is not a file it can add, it MUST tell the person and point them to the page, where they can drop or paste it.

Keeping what exists working:

22. A session folder written at contract 1.4.0 or earlier MUST stay valid. Its references MUST show as files the agent was given, in use, unchanged since they were added.
23. The session check MUST keep reporting a reference whose file is missing or changed, retired ones included.
24. The page MUST be usable with the keyboard alone, and each control MUST have an accessible name.
25. On the project site, which has no server, the page MUST show the session's brief and references, and a reference added, edited or retired there MUST stay in the tab.

## Success criteria

- Open a session that is on round 3, follow the link from the header of the contact sheet and of the inspect screen: the brief is there, every reference is there at a readable size with its note, and each says which round first had it.
- Drop an image on the page, give it the note "the type from this, not the colour", reload: it is listed as added on the page. Start the next round: `start_round` returns it marked new, with its path and note, beside the earlier references marked unchanged.
- On the inspect screen of R2 V-03, choose "Use as reference": the page lists it as R2 V-03, and the image file is identical to the variant's. Have the agent add a variant of another session by path: the page names that session, round and variant.
- Add the same image twice, then a PDF and an 11 MB photo: one reference is stored, the other two are refused with a reason, and the session folder is otherwise unchanged.
- While a round is `ready`, switch a guide to `fixed` and retire another reference, then send the round: `get_feedback` names both changes, the strip on the contact sheet no longer shows the retired one, and the page still does.
- Edit a note on the page, then have the agent call `add_reference` for the same file with other words: the page's note is unchanged and the tool result says so.
- Add a reference, set its role and note, and retire it, using the keyboard only.
- Open the demo session, written before this change: it validates, and its references show with their notes. On the project site, add a reference: it shows until the tab is closed.
- Add a reference after a round is `judged`: the round's files are unchanged.
