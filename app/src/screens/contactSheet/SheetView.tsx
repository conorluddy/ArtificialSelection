import { Kbd, Segmented, VariantTile } from "@ui";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ReferenceStrip } from "../../components/References";
import { UseAsReference } from "../../components/UseAsReference";
import type { RoundId } from "../../domain/ids";
import type { Round, Variant, VariantFlag } from "../../domain/studio.types";
import type { Navigate } from "../../routing/useRoute";
import { useFlagSaves } from "../../services/useFlagSaves";
import { useStudioMutation } from "../../services/useStudioMutation";
import styles from "./SheetView.module.css";
import { currentVariantAmong, neighbourOf, type SheetMove, variantsByFilter } from "./sheetCulling";
import type { SheetData } from "./sheetData";
import { formatVariantLabel } from "./sheetData";
import { asSheetFilter, readSheetMemory, type SheetFilter, writeSheetMemory } from "./sheetMemory";

// === PUBLIC API ===

/**
 * Heading with the round's state, the filters and the grid of tiles. One tile is current: the arrows move it,
 * P and X flag it, Enter opens it. A flag says something about the whole design and never touches a region.
 */
export function SheetView({ data, navigate }: { data: SheetData; navigate: Navigate }) {
  const { round, variants, markCountByVariant, flagByVariant } = data;
  const [filter, setFilter] = useState<SheetFilter>(() => readSheetMemory(round.id).filter);
  const [currentNumber, setCurrentNumber] = useState(() => readSheetMemory(round.id).currentVariantNumber);
  const gridRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLDivElement>(null);
  const flagWrites = useStudioMutation();
  const flagSaves = useFlagSaves();
  const canFlag = round.status === "ready";

  const byFilter = variantsByFilter(variants, flagByVariant, markCountByVariant);
  const shownVariants = byFilter[filter];
  const current = currentVariantAmong(shownVariants, currentNumber);

  useRestoredPosition(round.id, gridRef);
  useRememberScroll(round.id);
  useRememberCurrent(round.id, current);
  useFocusAfterVariantLeaves({ current, shownCount: shownVariants.length, gridRef, filterRef });

  function changeFilter(next: SheetFilter) {
    setFilter(next);
    writeSheetMemory(round.id, { ...readSheetMemory(round.id), filter: next });
  }

  function openVariant(variant: Variant) {
    setCurrentNumber(variant.number);
    writeSheetMemory(round.id, { filter, scrollTopPx: window.scrollY, currentVariantNumber: variant.number });
    navigate({ name: "inspect", workspaceId: data.workspace.id, roundId: round.id, variantId: variant.id });
  }

  /** The same flag again clears it; the other flag replaces it. The current variant stays where it is. */
  function toggleFlag(variant: Variant, flag: VariantFlag) {
    setCurrentNumber(variant.number);
    flagSaves.track(variant.id);
    const next = flagByVariant.get(variant.id) === flag ? null : flag;
    void flagWrites.run((repository) => repository.setFlag(variant.id, next));
  }

  function moveCurrent(move: SheetMove) {
    const target = current && neighbourOf(shownVariants, current, move, columnCountOf(gridRef.current));
    if (target) {
      setCurrentNumber(target.number);
      tileButtonOf(gridRef.current, target.number)?.focus();
    }
  }

  useSheetKeys({
    onMove: moveCurrent,
    onFlag: (flag) => {
      if (canFlag && current) {
        toggleFlag(current, flag);
      }
    },
    onOpen: () => {
      if (current) {
        openVariant(current);
      }
    },
    onToggleMarked: () => changeFilter(filter === "marked" ? "all" : "marked"),
  });

  return (
    <div className={styles.sheet}>
      <div className={styles.heading}>
        <h2 className={styles.roundName}>{round.name ?? `Round ${round.number}`}</h2>
        <span className={styles.lineage}>{describeLineage(data)}</span>
        <ReferenceStrip
          references={data.workspace.references}
          workspaceId={data.workspace.id}
          navigate={navigate}
        />
        <span className={styles.spacer} />
        {current ? (
          <UseAsReference
            // A new dialog for each variant, so a draft note never moves to another design.
            key={current.id}
            variant={current}
            label={`R${round.number} ${formatVariantLabel(current.number)}`}
            workspaceId={data.workspace.id}
            navigate={navigate}
          />
        ) : null}
        <span className={styles.state} role="status" aria-live="polite">
          {describeRoundState(round.status, variants.length)}
        </span>
        <div ref={filterRef}>
          <Segmented
            aria-label="Filter variants"
            options={FILTER_LABELS.map(({ value, label }) => ({
              value,
              label: `${label} · ${byFilter[value].length}`,
            }))}
            value={filter}
            onValueChange={(value) => changeFilter(asSheetFilter(value))}
          />
        </div>
      </div>
      <div className={styles.body}>
        <RoundNotes summary={round.summary} personNote={round.personNote} />
        <div className={styles.main}>
          {flagWrites.state.status === "failed" ? (
            <p className={styles.fault} role="alert">
              Not flagged. {flagWrites.state.error.message}
            </p>
          ) : null}
          {shownVariants.length === 0 ? (
            <EmptyFilter filter={filter} hasAnyVariant={variants.length > 0} />
          ) : (
            <div className={styles.grid} ref={gridRef}>
              {shownVariants.map((variant) => (
                <VariantTile
                  key={variant.id}
                  data-variant-number={variant.number}
                  variantId={formatVariantLabel(variant.number)}
                  state="done"
                  src={variant.artwork.imageUrl}
                  aspectRatio={`${round.inputs.brief.canvas.widthPx} / ${round.inputs.brief.canvas.heightPx}`}
                  markCount={markCountByVariant.get(variant.id) ?? 0}
                  isSelected={variant.id === current?.id}
                  // A rendering round takes no flags, so its tiles have no controls.
                  flag={round.status === "rendering" ? undefined : (flagByVariant.get(variant.id) ?? null)}
                  isFlagLocked={!canFlag}
                  onFlag={(flag) => toggleFlag(variant, flag)}
                  onRetryFlagSave={flagSaves.failedVariantIds.has(variant.id) ? flagSaves.retry : undefined}
                  onFocus={() => setCurrentNumber(variant.number)}
                  onOpen={() => openVariant(variant)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      <p className={styles.hint}>
        <Kbd>←↑↓→</Kbd> move
        {canFlag ? (
          <>
            <Kbd>P</Kbd> pick <Kbd>X</Kbd> reject
          </>
        ) : null}
        <Kbd>↵</Kbd> open <Kbd>M</Kbd> marked only
      </p>
    </div>
  );
}

// === PRIVATE HELPERS ===

const FILTER_LABELS: readonly { value: SheetFilter; label: string }[] = [
  { value: "all", label: "ALL" },
  { value: "picked", label: "PICKED" },
  { value: "rejected", label: "REJECTED" },
  { value: "unflagged", label: "UNFLAGGED" },
  { value: "marked", label: "MARKED" },
];

function RoundNotes({ summary, personNote }: { summary: string | null; personNote: string | null }) {
  if (!summary && !personNote) {
    return null;
  }
  return (
    <aside className={styles.notes} aria-label="Round notes">
      {summary ? (
        <section className={styles.note}>
          <span className={styles.noteLabel}>AGENT</span>
          {paragraphsOf(summary).map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </section>
      ) : null}
      {personNote ? (
        <section className={styles.note}>
          <span className={styles.noteLabel}>YOUR NOTE</span>
          {paragraphsOf(personNote).map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </section>
      ) : null}
    </aside>
  );
}

/** A note's paragraphs: its lines, without the empty ones. */
function paragraphsOf(note: string): string[] {
  return note
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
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

const EMPTY_FILTER_MESSAGES: Record<SheetFilter, { heading: string; advice: string }> = {
  all: {
    heading: "Waiting for the agent's first image",
    advice: "Designs appear as the agent renders them.",
  },
  picked: { heading: "Nothing picked yet", advice: "Press P on a design worth continuing." },
  rejected: { heading: "Nothing rejected yet", advice: "Press X on a design that should not be continued." },
  unflagged: { heading: "Every design has a flag", advice: "Nothing is left to pick or reject." },
  marked: { heading: "Nothing marked yet", advice: "Open a design and mark a detail to see it here." },
};

function EmptyFilter({ filter, hasAnyVariant }: { filter: SheetFilter; hasAnyVariant: boolean }) {
  const { heading, advice } = EMPTY_FILTER_MESSAGES[hasAnyVariant ? filter : "all"];
  return (
    <div className={styles.empty} role="status">
      <h3 className={styles.emptyHeading}>{heading}</h3>
      <p>{advice}</p>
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

/** The open button of a variant's tile. */
function tileButtonOf(grid: HTMLElement | null, variantNumber: number): HTMLElement | null {
  return grid?.querySelector<HTMLElement>(`[data-variant-number="${variantNumber}"] button`) ?? null;
}

/** How many tiles the grid puts on its first row, read from where the browser laid them out. */
function columnCountOf(grid: HTMLElement | null): number {
  const tiles = grid ? [...grid.children].filter((tile) => tile instanceof HTMLElement) : [];
  const firstTop = tiles[0]?.offsetTop;
  return tiles.filter((tile) => tile.offsetTop === firstTop).length || 1;
}

/** Puts back the scroll and keyboard focus the person left with, once the tiles are in the page. */
function useRestoredPosition(roundId: RoundId, gridRef: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const memory = readSheetMemory(roundId);
    if (memory.currentVariantNumber !== null) {
      tileButtonOf(gridRef.current, memory.currentVariantNumber)?.focus({ preventScroll: true });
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

function useRememberCurrent(roundId: RoundId, current: Variant | null) {
  const currentNumber = current?.number ?? null;
  useEffect(() => {
    if (currentNumber !== null) {
      writeSheetMemory(roundId, { ...readSheetMemory(roundId), currentVariantNumber: currentNumber });
    }
  }, [roundId, currentNumber]);
}

/**
 * When the tile that held focus leaves the filtered view, focus would fall to the page. It goes to the tile that
 * became current instead, and to the filter when nothing is left to show.
 */
function useFocusAfterVariantLeaves(input: {
  current: Variant | null;
  shownCount: number;
  gridRef: React.RefObject<HTMLDivElement | null>;
  filterRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { current, shownCount, gridRef, filterRef } = input;
  const currentNumber = current?.number ?? null;
  const previous = useRef({ currentNumber, shownCount });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { currentNumber, shownCount };
    const hasLostFocus = document.activeElement === null || document.activeElement === document.body;
    if (shownCount === 0 && before.shownCount > 0) {
      filterRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    } else if (currentNumber !== null && shownCount < before.shownCount && hasLostFocus) {
      tileButtonOf(gridRef.current, currentNumber)?.focus();
    }
  }, [currentNumber, shownCount, gridRef, filterRef]);
}

interface SheetKeyHandlers {
  onMove: (move: SheetMove) => void;
  onFlag: (flag: VariantFlag) => void;
  onOpen: () => void;
  onToggleMarked: () => void;
}

/** What each key does, by `KeyboardEvent.key` in lower case. */
const SHEET_KEYS: Readonly<Record<string, (handlers: SheetKeyHandlers) => void>> = {
  arrowleft: (handlers) => handlers.onMove("left"),
  arrowright: (handlers) => handlers.onMove("right"),
  arrowup: (handlers) => handlers.onMove("up"),
  arrowdown: (handlers) => handlers.onMove("down"),
  p: (handlers) => handlers.onFlag("pick"),
  x: (handlers) => handlers.onFlag("reject"),
  m: (handlers) => handlers.onToggleMarked(),
  enter: (handlers) => handlers.onOpen(),
  " ": (handlers) => handlers.onOpen(),
};
const ACTIVATION_KEYS = new Set(["enter", " "]);

/**
 * The sheet's keys, heard anywhere on the page. They are left alone while the person types, while Ctrl, Alt or
 * Meta is held, and Enter and Space are left to whatever button or link has focus.
 */
function useSheetKeys(handlers: SheetKeyHandlers) {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const isModified = event.metaKey || event.ctrlKey || event.altKey;
      if (event.defaultPrevented || isModified || isTypingTarget(event.target)) {
        return;
      }
      const key = event.key.toLowerCase();
      const action = SHEET_KEYS[key];
      if (!action || (ACTIVATION_KEYS.has(key) && isActivatable(event.target))) {
        return;
      }
      action(latest.current);
      event.preventDefault();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);
}

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

/** A button or link with focus answers Enter and Space itself. */
function isActivatable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest("button, a, summary") !== null;
}
