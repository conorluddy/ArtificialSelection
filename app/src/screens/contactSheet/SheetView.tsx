import { Kbd, Segmented, VariantTile } from "@ui";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ReferenceStrip } from "../../components/References";
import type { RoundId } from "../../domain/ids";
import type { Round, Variant } from "../../domain/studio.types";
import type { Navigate } from "../../routing/useRoute";
import styles from "./SheetView.module.css";
import type { SheetData } from "./sheetData";
import { formatVariantLabel } from "./sheetData";
import { readSheetMemory, type SheetFilter, writeSheetMemory } from "./sheetMemory";

// === PUBLIC API ===

/** Heading with the round's state, the All / Marked filter and the grid of tiles. */
export function SheetView({ data, navigate }: { data: SheetData; navigate: Navigate }) {
  const { round, variants, markCountByVariant } = data;
  const [filter, setFilter] = useState<SheetFilter>(() => readSheetMemory(round.id).filter);
  const [openedVariantNumber, setOpenedVariantNumber] = useState(
    () => readSheetMemory(round.id).openedVariantNumber,
  );
  const gridRef = useRef<HTMLDivElement>(null);

  useRestoredPosition(round.id, gridRef);
  useRememberScroll(round.id);
  useMarkedShortcut(() => changeFilter((current) => (current === "marked" ? "all" : "marked")));

  const markedVariants = variants.filter((variant) => (markCountByVariant.get(variant.id) ?? 0) > 0);
  const shownVariants = filter === "marked" ? markedVariants : variants;

  function changeFilter(next: SheetFilter | ((current: SheetFilter) => SheetFilter)) {
    setFilter((current) => {
      const resolved = typeof next === "function" ? next(current) : next;
      writeSheetMemory(round.id, { ...readSheetMemory(round.id), filter: resolved });
      return resolved;
    });
  }

  function openVariant(variant: Variant) {
    setOpenedVariantNumber(variant.number);
    writeSheetMemory(round.id, { filter, scrollTopPx: window.scrollY, openedVariantNumber: variant.number });
    navigate({ name: "inspect", workspaceId: data.workspace.id, roundId: round.id, variantId: variant.id });
  }

  return (
    <div className={styles.sheet}>
      <div className={styles.heading}>
        <h2 className={styles.roundName}>{round.name ?? `Round ${round.number}`}</h2>
        <span className={styles.lineage}>{describeLineage(data)}</span>
        <ReferenceStrip references={data.workspace.references} />
        <span className={styles.spacer} />
        <span className={styles.state} role="status" aria-live="polite">
          {describeRoundState(round.status, variants.length)}
        </span>
        <Segmented
          aria-label="Filter variants"
          options={[
            { value: "all", label: `ALL · ${variants.length}` },
            { value: "marked", label: `MARKED · ${markedVariants.length}` },
          ]}
          value={filter}
          onValueChange={(value) => changeFilter(value === "marked" ? "marked" : "all")}
        />
      </div>
      <RoundNotes summary={round.summary} personNote={round.personNote} />
      {shownVariants.length === 0 ? (
        <EmptyFilter hasAnyVariant={variants.length > 0} />
      ) : (
        <div className={styles.grid} ref={gridRef}>
          {shownVariants.map((variant) => (
            <SheetTile
              key={variant.id}
              variant={variant}
              data={data}
              isOpened={variant.number === openedVariantNumber}
              onOpen={() => openVariant(variant)}
            />
          ))}
        </div>
      )}
      <p className={styles.hint}>
        Designs appear as the agent renders them. <Kbd>↵</Kbd> open <Kbd>M</Kbd> marked only
      </p>
    </div>
  );
}

// === PRIVATE HELPERS ===

function SheetTile({
  variant,
  data,
  isOpened,
  onOpen,
}: {
  variant: Variant;
  data: SheetData;
  isOpened: boolean;
  onOpen: () => void;
}) {
  const { brief } = data.round.inputs;
  return (
    <VariantTile
      data-variant-number={variant.number}
      variantId={formatVariantLabel(variant.number)}
      state="done"
      src={variant.artwork.imageUrl}
      aspectRatio={`${brief.canvas.widthPx} / ${brief.canvas.heightPx}`}
      markCount={data.markCountByVariant.get(variant.id) ?? 0}
      isSelected={isOpened}
      onOpen={onOpen}
    />
  );
}

function RoundNotes({ summary, personNote }: { summary: string | null; personNote: string | null }) {
  if (!summary && !personNote) {
    return null;
  }
  return (
    <div className={styles.notes}>
      {summary ? (
        <p>
          <span className={styles.noteLabel}>AGENT</span>
          {summary}
        </p>
      ) : null}
      {personNote ? (
        <p>
          <span className={styles.noteLabel}>YOUR NOTE</span>
          {personNote}
        </p>
      ) : null}
    </div>
  );
}

function describeRoundState(status: Round["status"], variantCount: number): string {
  if (status === "rendering") {
    return `AGENT RENDERING · ${pad(variantCount)} SO FAR`;
  }
  if (status === "ready") {
    return `${pad(variantCount)} DESIGNS`;
  }
  return "SENT TO AGENT";
}

function EmptyFilter({ hasAnyVariant }: { hasAnyVariant: boolean }) {
  return (
    <div className={styles.empty} role="status">
      <h3 className={styles.emptyHeading}>
        {hasAnyVariant ? "Nothing marked yet" : "Waiting for the agent's first image"}
      </h3>
      <p>
        {hasAnyVariant
          ? "Open a design and mark a detail to see it here."
          : "Designs appear as the agent renders them."}
      </p>
    </div>
  );
}

function describeLineage({ round, parentRound }: SheetData): string {
  const label = `R${round.number}`;
  if (round.parent.kind === "root") {
    return `${label} · ROOT`;
  }
  if (parentRound) {
    return `${label} · FROM R${parentRound.number}`;
  }
  return `${label} · PARENT UNKNOWN`;
}

function pad(count: number): string {
  return String(count).padStart(2, "0");
}

/** Puts back the scroll and keyboard focus the person left with, once the tiles are in the page. */
function useRestoredPosition(roundId: RoundId, gridRef: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const memory = readSheetMemory(roundId);
    if (memory.openedVariantNumber !== null) {
      const openedButton = gridRef.current?.querySelector<HTMLElement>(
        `[data-variant-number="${memory.openedVariantNumber}"] button`,
      );
      openedButton?.focus({ preventScroll: true });
    }
    window.scrollTo(0, memory.scrollTopPx);
  }, [roundId, gridRef]);
}

function useRememberScroll(roundId: RoundId) {
  useEffect(() => {
    const remember = () =>
      writeSheetMemory(roundId, { ...readSheetMemory(roundId), scrollTopPx: window.scrollY });
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, [roundId]);
}

function useMarkedShortcut(toggleMarkedOnly: () => void) {
  const latestToggle = useRef(toggleMarkedOnly);
  latestToggle.current = toggleMarkedOnly;
  const handleKey = useCallback((event: KeyboardEvent) => {
    const isModified = event.metaKey || event.ctrlKey || event.altKey;
    if (event.key.toLowerCase() !== "m" || isModified || isTypingTarget(event.target)) {
      return;
    }
    latestToggle.current();
  }, []);
  useEffect(() => {
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [handleKey]);
}

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}
