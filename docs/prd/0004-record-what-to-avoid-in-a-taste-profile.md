---
id: PRD-0004
title: Record what to avoid in a taste profile
status: abandoned
date: "2026-12-24"
---

# PRD-0004: Record what to avoid in a taste profile

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A designer rejects a poster because the headline is illegible. They may love the gradient behind it. If the agent learns "avoid gradients" from that rejection, the next brief starts with a restriction the designer never chose. Equally, a designer who really does want to avoid gradients has to say so again in every session, because nothing carries from one session to the next: the session folder is the only state (ADR-0002), categories are per session (PRD-0003 left a shared list as a separate question), and the feedback rules stop a trait rated 1 or 2 from being carried forward only inside the session it was rated in.

Abandoned on 2026-12-24. This document extends taste profiles, which have no PRD yet, and the first three open questions belong to that document. Its requirements are to be folded into the taste profile PRD when one is written.

## Goals

- The person can say what to avoid, where it applies and when to make an exception, once, and have later sessions respect it.
- A preference can be traced back to the person's own words, and the person can change their mind.
- Nothing becomes a lasting preference unless the person said so.

## Non-goals

- The profile itself: where it is stored, how a project is identified and how it reaches the agent. This document only adds avoidance preferences to it.
- Inferring a lasting dislike from ratings or rejections.
- Enforcing a preference. The tool never looks at pixels or calls a model, so a preference is an instruction to the agent, not a check on the result.

## Open questions

- **Does this stand alone?** Options: fold these requirements into the taste profile PRD when it is written; or keep this document and approve it after that one.
- **Where a preference wider than one session lives.** ADR-0002 and ADR-0006 say the session folder is the only state. Options: a file under `<root>/selection/`, beside the sessions; a file in the person's home directory; both, one per scope. This needs an ADR, and the profile PRD should own it.
- **What a project is.** The product has a sessions root and sessions, and nothing in between. Options: the root is the project; or a named profile the person picks for each session.
- **What a session folder carries when it is copied or committed.** Options: the wording of the preferences that applied to each round, as a judgment carries its category snapshot; or nothing, so the folder reads the same with or without a profile.
- **How a suggestion is offered.** Options: quote a single note; or group similar notes for the person to review together.

## Requirements

1. The review page MUST let the person write an avoidance preference with its wording and one scope: session, project or personal.
2. The review page MUST let the person start a preference from a judgment. The wording starts as that judgment's note [ASSUMPTION: confirm] and stays editable, and the saved preference MUST record the session, round and judgment ID it came from.
3. The review page MUST NOT save a preference until the person confirms its wording and scope. A rating of 1 or 2, a rejection (PRD-0007) or a suggestion from the agent MUST NOT change the profile, and the agent's tools MUST NOT write preferences.
4. `open_session` and `start_round` MUST return the avoidance preferences active for the session, each with its wording and scope, and the review page MUST show the same list for that session.
5. The review page MUST let the person suspend a project or personal preference for one session. A suspended preference MUST be left out of that session's tool results and MUST stay active everywhere else.
6. The server's guidance to the agent MUST say that the brief, a reference's note and the round note outrank a preference, and MUST tell the agent to ask the person before rendering when it cannot reconcile them.
7. When the person edits, disables or deletes a preference, the next `start_round` in every session it applies to MUST return the revised list.
8. Editing or deleting a preference MUST NOT change any judgment, including the one it was started from.
9. In a root with no profile, the tools and the review page MUST behave as they do without this feature, returning an empty list.
10. A session folder MUST NOT contain notes or images from another session, whatever preferences applied to it.
11. The project site, which has no server, MUST keep working: preferences stay in the tab.

## Success criteria

- Reject a poster with a gradient. A new session receives no avoidance preference. Confirm "Avoid gradients behind small type" for one project, and only that project's later sessions receive it from `start_round`.
- Suspend the preference in one session. Reopen that session and a sibling session: the first receives nothing, the second still receives the preference.
- Delete the preference. The judgment it was started from is unchanged, byte for byte.
- The end-to-end test confirms a preference in one session and reads it from `start_round` in a second.
