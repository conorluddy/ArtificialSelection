import type { Reference, Round } from "../domain/studio.types";

// How a reference is put into words on the page.

// === PUBLIC API ===

/** For screen readers: its role, its name and the person's note. */
export function describeReference(reference: Reference): string {
  const role = reference.isRetired
    ? "Retired reference"
    : reference.role === "fixed"
      ? "Fixed reference"
      : "Guide reference";
  return `${role}: ${reference.id}${reference.note ? `. Your note: ${reference.note}` : ""}`;
}

/** How it arrived: a file the agent was given, an image added on the page, or a variant. */
export function describeArrival(reference: Reference, sessionId: string): string {
  const { provenance } = reference;
  switch (provenance.kind) {
    case "file":
      return "A FILE THE AGENT WAS GIVEN";
    case "page":
      return "ADDED ON THIS PAGE";
    case "variant": {
      const variant = `R${provenance.round} · ${provenance.variantFileId.toUpperCase()}`;
      return provenance.session === sessionId
        ? `A VARIANT · ${variant}`
        : `A VARIANT OF ${provenance.session.toUpperCase()} · ${variant}`;
    }
  }
}

/** "Since R2", or that no round has been started since the reference was added. */
export function describeFirstRound(reference: Reference, rounds: readonly Round[]): string {
  const addedAt = Date.parse(reference.addedAt);
  const first = [...rounds]
    .sort((left, right) => left.number - right.number)
    .find((round) => Date.parse(round.createdAt) >= addedAt);
  return first
    ? `THE AGENT HAS HAD IT SINCE R${first.number}`
    : "NO ROUND HAS BEEN STARTED SINCE IT WAS ADDED";
}
