// === TYPES ===

declare const brand: unique symbol;
type Branded<T, Name extends string> = T & { readonly [brand]: Name };

export type WorkspaceId = Branded<string, "WorkspaceId">;
export type RoundId = Branded<string, "RoundId">;
export type VariantId = Branded<string, "VariantId">;
export type RegionId = Branded<string, "RegionId">;
export type JudgmentId = Branded<string, "JudgmentId">;
export type CategoryId = Branded<string, "CategoryId">;

// === PUBLIC API ===

/** A new opaque ID for stored records. Human-facing labels (R1, V-07, M-01) are separate, sequential fields. */
export function createId<Id extends string>(): Id {
  return crypto.randomUUID() as Id;
}

/** Trusts a string read from an address or storage as an ID of the given kind. Lookups still validate it exists. */
export function asId<Id extends string>(value: string): Id {
  return value as Id;
}
