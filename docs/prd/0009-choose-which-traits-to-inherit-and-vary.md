---
id: PRD-0009
title: Choose which traits to inherit and vary
status: draft
date: "2026-12-24"
---

# PRD-0009: Choose which traits to inherit and vary

<!-- status: draft | approved | shipped | abandoned -->

## Problem

“Keep the layout of V02, use the lettering from V05 and go wild with colour” expresses three different decisions. A high rating alone cannot tell the agent which details must survive and which it may vary.

## Goals

- Let the person choose a starting design, borrow specific traits from other variants and bound the changes to each trait.
- Show which requests shaped a result and where the agent had to compromise.

## Non-goals

- Editing layers, prescribing renderer settings or guaranteeing pixel-level fidelity from a generative tool.

## Open questions

- Should the first version accept donors from earlier rounds as well as the visible sheet? [ASSUMPTION: confirm] Allow any completed design in the same session.
- For a marked region, should the page suggest its existing category or ask the person to choose one?

## Requirements

1. While reviewing a ready round, the person MUST be able to choose a base and assign a source variant or marked region per trait. The controls MUST use the session's categories, including custom ones from PRD-0003.
2. Each trait MUST support clearing the instruction, locking it or allowing low, moderate or high variation. The page MUST explain the choices in design terms.

   | Setting | Example for typography |
   | --- | --- |
   | Locked | Preserve the chosen type treatment |
   | Low | Adjust spacing within that treatment |
   | Moderate | Explore weights and scale within the family |
   | High | Try different type families and hierarchies |

3. Before sending, the person MUST see the base, each donor, its requested change and any region note. Two incompatible settings for the same trait and target MUST require a choice. Clearing an instruction MUST leave the original judgment intact.
4. Sending MUST freeze the category wording, source round, variant, optional region and requested variation. `get_feedback` and the following `start_round` MUST preserve these details. Later category edits MUST leave the request readable.
5. The guidance MUST apply explicit trait limits before the general direction in PRD-0005. A lock is a request to preserve a trait. If a fixed reference conflicts or a source cannot be used, the agent MUST be directed to surface the problem before substituting anything.
6. Each resulting variant MUST identify the sources and traits actually used, separately from the judgments it answers via `responds_to`. The round summary MUST disclose unmet locks. An unverified lock MUST NOT be presented as verified.

## Success criteria

- Lock the layout of R1/V02, borrow R2/V05's lettering with low variation and set colour to high. Reopen before rendering and verify that the agent receives all three independent instructions.
- Rename the lettering category after sending. Inspect the result and recover the original wording, donors and any reported deviations.
- Submit a round without trait instructions. The existing feedback loop still works without requiring a base.
