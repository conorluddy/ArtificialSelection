// === PUBLIC API ===

/**
 * A counter that rises whenever stored data changes. Queries re-run when it moves, so every screen shows what
 * storage holds without each one tracking which records changed. Fine at the scale of one person's browser.
 */
export interface DataRevision {
  current(): number;
  bump(): void;
  subscribe(listener: () => void): () => void;
}

export function createDataRevision(): DataRevision {
  let revision = 0;
  const listeners = new Set<() => void>();
  return {
    current: () => revision,
    bump() {
      revision += 1;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
