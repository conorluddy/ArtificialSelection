---
id: ADR-0003
title: One Zod schema per record gives the type, the file check and the tool input
status: accepted
date: "2026-12-19"
prd: PRD-0001
---

# ADR-0003: One Zod schema per record gives the type, the file check and the tool input

## Context

Each record in the session folder has three descriptions that must agree: the TypeScript type the code uses, the check applied when a file is read from disk, and the input shape of the MCP tool that writes it. VCR kept the first as hand-written interfaces and the second as JSON Schema files checked by Ajv, and they had already drifted (the schema allowed `claims` on a variant; the type did not). The MCP TypeScript SDK (`@modelcontextprotocol/server` 2.6.0, checked 2026-12-19) takes tool input as a Standard Schema, depends on Zod 4 itself, and documents its examples with Zod.

## Decision

`src/session/records.ts` holds one Zod 4 schema per record. Types are inferred from the schemas, files are parsed with them when read, and the tool inputs (`briefInputSchema`, `variantInputSchema`) are built from the same field definitions. Objects are strict: an unknown field is an error. The JSON Schema files and Ajv are not carried over. Rules that span files (round order, a variant's image existing, judgment IDs resolving) stay as hand-written checks in `sessionCheck.ts`.

Constants the review page needs at run time live in `contract.ts`, which does not import Zod; the page imports record types only, so the schema library stays out of the browser bundle.

## Consequences

- A record's type and its file check cannot disagree, because one is inferred from the other. A field that a record shares with its tool input is defined once and used by both. A field added to a record alone does not reach the tool input until someone adds it there.
- A malformed variant or brief is refused at the tool call with the field named, instead of surfacing later on the review page.
- Strict objects mean a file written by a newer version with an extra field fails on an older one. That is the intended reading of a versioned contract, and it means additive changes still need a version decision.
- Zod is a runtime dependency, but one the MCP SDK already brings.
- There are no standalone JSON Schema files for other tools to consume. Zod can emit them if that is ever needed.
