---
id: PRD-0004
title: Record what to avoid in a taste profile
status: draft
date: "2026-12-24"
---

# PRD-0004: Record what to avoid in a taste profile

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A designer rejects a poster because the headline is illegible. They may love the gradient behind it. If the agent learns “avoid gradients” from that rejection, the next brief starts with a restriction the designer never chose. Equally, a designer who really does want to avoid gradients has to keep saying so.

## Goals

- Once taste profiles are available, let the person say what to avoid, where it applies and when to make an exception.
- Make it easy to trace a preference back to the person's own words and change their mind.

## Non-goals

- Building the underlying profile system, inferring permanent dislikes from ratings, or enforcing visual rules in a renderer.

## Open questions

- How will the profile work identify a project across folders? Use its existing project identity or ask the person to choose a named profile?
- Should a suggested preference quote a single note or group similar notes for review?

## Requirements

1. The person MUST be able to write an avoidance preference directly or start from a judgment, edit the wording and choose personal, project or session scope before saving. When a judgment is the source, the person MUST be able to identify it in the source session.
2. The page MUST ask the person to confirm before activating a preference. Rejections, low ratings and agent suggestions alone MUST leave the profile unchanged.
3. Before rendering, the review page and the agent MUST agree on the active wording and scope. The person MUST be able to suspend a broader preference for this session without changing it elsewhere.
4. An explicit instruction in the current brief or round MUST take precedence over a conflicting preference. If the agent cannot reconcile the instructions, its guidance MUST direct it to ask before rendering.
5. The person MUST be able to edit, disable or delete a preference. The next round MUST use the revised selection and earlier judgments MUST retain their original wording.
6. A session without a profile MUST still work. Sharing a session MUST NOT expose unrelated preferences, source images or notes from other sessions.

## Success criteria

- Reject a poster with a gradient. A new session receives no avoidance instruction. Confirm “Avoid gradients behind small type” for one project and only that project's subsequent briefs receive it.
- Suspend the preference for one brief. Reopen that session and a sibling session and verify their respective instructions. Deleting the preference leaves the original judgment intact.
