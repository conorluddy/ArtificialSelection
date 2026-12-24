---
id: PRD-0005
title: Choose how widely the next round explores
status: draft
date: "2026-12-24"
---

# PRD-0005: Choose how widely the next round explores

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A person gives the headline five stars and asks for a completely different composition. The agent has to infer how far to go from the ratings and a sentence in the round note. Today's “Go wider”, “Narrow down” and “Nearly there” presets help, but their meaning can disappear when the note is edited.

## Goals

- Give the person a predictable way to set the breadth of the next round while keeping their own instructions intact.

## Non-goals

- Choosing a rendering tool, setting a model temperature or changing the number of variants.

## Open questions

- Should the choice clear after each round, or carry forward visibly until changed? [ASSUMPTION: confirm] Apply it to the next round only.

## Requirements

1. While reviewing a ready round, the person MUST be able to choose or clear one direction on the send screen. Each option MUST explain the change it asks for.

   | Direction | What the agent should do |
   | --- | --- |
   | Wild | Try unrelated approaches within the brief and fixed constraints. |
   | Explore | Use what worked as a starting point for new directions. |
   | Evolve | Combine successful traits from the selected work. |
   | Refine | Stay close to a preferred design and vary one aspect at a time. |
   | Polish | Limit changes to the corrections the person requested. |

2. The selector MUST replace the competing breadth presets. Changing it MUST preserve free text, count and scope instructions. Existing notes MUST remain verbatim.
3. Sending MUST freeze the choice with that round. History, `get_feedback` and the following `start_round` MUST convey the same choice after reopening.
4. The agent's guidance MUST give explicit notes and fixed constraints priority over its interpretation of ratings, including notes without stars. A chosen direction MUST override generic advice to add exploratory variants.
5. If Polish has no requested correction or the selected instructions conflict, the guidance MUST tell the agent to ask for clarification before generating. With no choice, existing round guidance MUST still work.
6. The next round summary MUST explain how the agent applied the direction and identify any instruction it could not follow.

## Success criteria

- Submit identical ratings under Wild and Polish. The agent receives distinct instructions. Only the Polish handoff limits changes to the named correction.
- Switch from Explore to Refine, clear the choice, then send. The typed note and count survive and no stale direction reaches the agent.
- Reopen a session with an older “Go wider” note and verify that no structured choice has been inferred.
