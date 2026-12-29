import { Button, Kbd, Segmented } from "@ui";
import { useRef, useState } from "react";
import { UseAsReference } from "../../components/UseAsReference";
import { createId, type RegionId } from "../../domain/ids";
import type { StudioError } from "../../domain/result";
import type { RegionRect, RoundStatus, VariantFlag } from "../../domain/studio.types";
import { useFlagSaves } from "../../services/useFlagSaves";
import { useStudioMutation } from "../../services/useStudioMutation";
import type { DeletedRegion } from "../../session/repository.types";
import { ScreenFrame } from "../../shell/ScreenFrame";
import { roundTrail } from "../../shell/trail";
import type { ScreenProps } from "../screen.types";
import styles from "./Inspect.module.css";
import { InspectCanvas, type RegionDraft } from "./InspectCanvas";
import { RatingLegend } from "./PopoverRows";
import { RegionList } from "./RegionList";
import { RegionPopover } from "./RegionPopover";
import { scaleForZoom, type ZoomMode } from "./regionGeometry";
import { type InspectData, useInspectData } from "./useInspectData";
import { useInspectKeyboard } from "./useInspectKeyboard";
import { useIgnoreStrayFileDrops } from "./useNoteImages";
import { usePopoverPosition, useViewportSize } from "./useStageLayout";

// === PUBLIC API ===

/** Canvas screen: 03 Inspect and mark + 04 Region popover. */
export function InspectScreen({ route, navigate }: ScreenProps<"inspect">) {
  const data = useInspectData(route.workspaceId, route.roundId, route.variantId);
  // Held above the per-variant view, so a reviewer stepping through designs keeps the same zoom.
  const [zoomMode, setZoomMode] = useState<ZoomMode>("fit");
  if (data.status !== "ready") {
    return (
      <ScreenFrame title="Inspect" navigate={navigate}>
        <div className={styles.status} role={data.status === "failed" ? "alert" : "status"}>
          {data.status === "loading" ? "Loading the design…" : describeLoadFailure(data.error)}
        </div>
      </ScreenFrame>
    );
  }
  return (
    <InspectReady
      key={route.variantId}
      data={data.value}
      route={route}
      navigate={navigate}
      viewing={{ zoomMode, setZoomMode }}
    />
  );
}

// === PRIVATE HELPERS ===

const ZOOM_OPTIONS = [
  { value: "fit", label: "FIT" },
  { value: "actual", label: "100%" },
] as const;

const FLAG_CONTROLS = [
  { flag: "pick", label: "Pick", key: "P" },
  { flag: "reject", label: "Reject", key: "X" },
] as const;

interface ViewingState {
  zoomMode: ZoomMode;
  setZoomMode(zoomMode: ZoomMode): void;
}

function InspectReady({
  data,
  route,
  navigate,
  viewing,
}: ScreenProps<"inspect"> & { data: InspectData; viewing: ViewingState }) {
  const { zoomMode, setZoomMode } = viewing;
  const { round, variant, variants, regions } = data;
  const brief = round.inputs.brief;
  const { artwork } = variant;
  const lockedReason = lockedReasonFor(round.status);
  // There is no marking mode to switch on: a round that can take marks is always being marked.
  const isMarkingActive = lockedReason === null;
  const variantLabel = `V-${String(variant.number).padStart(2, "0")}`;
  const [isOverlayHidden, setIsOverlayHidden] = useState(false);
  const [draft, setDraft] = useState<RegionDraft>({ kind: "none" });
  const [selectedRegionId, setSelectedRegionId] = useState<RegionId | null>(null);
  const [removed, setRemoved] = useState<DeletedRegion | null>(null);
  const regionWrites = useStudioMutation();
  const flagWrites = useStudioMutation();
  const flagSaves = useFlagSaves();
  const viewportRef = useRef<HTMLDivElement>(null);
  const artboardRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const viewportSize = useViewportSize(viewportRef);
  const scale = scaleForZoom(zoomMode, brief.canvas, viewportSize);
  const selectedRegion = regions.find((region) => region.id === selectedRegionId) ?? null;
  const popover = usePopoverPosition({
    stageRef,
    artboardRef,
    popoverRef,
    rect: selectedRegion?.rect ?? null,
    scale,
  });

  const index = variants.findIndex((candidate) => candidate.id === variant.id);
  const goToVariant = (offset: number) => {
    const target = variants[index + offset];
    if (target) {
      navigate({ ...route, variantId: target.id });
    }
  };

  /** The same flag again clears it; the other flag replaces it. No region or judgment is touched. */
  const toggleFlag = (flag: VariantFlag) => {
    flagSaves.track(variant.id);
    void flagWrites.run((repository) => repository.setFlag(variant.id, data.flag === flag ? null : flag));
  };

  const saveDrawnRegion = async (rect: RegionRect) => {
    const id = createId<RegionId>();
    const saved = await regionWrites.run((repository) =>
      repository.saveRegion({ id, variantId: variant.id, rect, elementLabel: null }),
    );
    if (saved.ok) {
      setSelectedRegionId(id);
    }
  };

  const closePopover = () => {
    const regionId = selectedRegionId;
    setSelectedRegionId(null);
    if (regionId) {
      document.querySelector<HTMLElement>(`[data-region-id="${regionId}"]`)?.focus();
    }
  };

  const removeRegion = async (regionId: RegionId) => {
    const deleted = await regionWrites.run((repository) => repository.deleteRegion(regionId));
    if (deleted.ok) {
      setRemoved(deleted.value.data);
      setSelectedRegionId((selected) => (selected === regionId ? null : selected));
    }
  };

  const undoRemove = async () => {
    if (!removed) {
      return;
    }
    const restored = await regionWrites.run((repository) => repository.restoreRegion(removed));
    if (restored.ok) {
      setRemoved(null);
    }
  };

  // Only the popover takes a dropped image; the artwork and the rest of the screen do not.
  useIgnoreStrayFileDrops();

  useInspectKeyboard({
    isMarking: isMarkingActive,
    isPopoverOpen: selectedRegion !== null,
    draft,
    artwork: brief.canvas,
    onDraftChange: setDraft,
    onSaveDraft: (rect) => void saveDrawnRegion(rect),
    onClosePopover: closePopover,
    onRemoveSelected: () => {
      if (selectedRegion) {
        void removeRegion(selectedRegion.id);
      }
    },
    onLeave: () => navigate({ name: "sheet", workspaceId: route.workspaceId, roundId: route.roundId }),
    onPrevious: () => goToVariant(-1),
    onNext: () => goToVariant(1),
    onFlag: toggleFlag,
  });

  const titleAdornment = (
    <span className={styles.counter}>
      {String(variant.number).padStart(2, "0")} / {String(variants.length).padStart(2, "0")} ·{" "}
      {brief.canvas.widthPx} × {brief.canvas.heightPx}
    </span>
  );

  const actions = (
    <>
      <Button variant="text" disabled={index <= 0} onClick={() => goToVariant(-1)}>
        ‹ Prev
      </Button>
      <Button variant="text" disabled={index >= variants.length - 1} onClick={() => goToVariant(1)}>
        Next ›
      </Button>
      {round.status === "rendering"
        ? null
        : FLAG_CONTROLS.map((control) => (
            <Button
              key={control.flag}
              variant="secondary"
              aria-pressed={data.flag === control.flag}
              aria-keyshortcuts={control.key}
              disabled={!isMarkingActive}
              onClick={() => toggleFlag(control.flag)}
            >
              {control.label}
            </Button>
          ))}
      {flagSaves.failedVariantIds.has(variant.id) ? (
        <span className={styles.flagFault} role="alert">
          NOT SAVED{" "}
          <Button variant="text" onClick={flagSaves.retry}>
            Retry
          </Button>
        </span>
      ) : null}
      {flagWrites.state.status === "failed" ? (
        <span className={styles.flagFault} role="alert">
          Not flagged. {flagWrites.state.error.message}
        </span>
      ) : null}
      <Segmented
        aria-label="Zoom"
        isGlass
        options={ZOOM_OPTIONS}
        value={zoomMode}
        onValueChange={(value) => setZoomMode(value === "actual" ? "actual" : "fit")}
      />
      <span className={styles.zoomReadout}>{Math.round(scale * 100)}%</span>
      <Button
        variant="secondary"
        aria-pressed={isOverlayHidden}
        onClick={() => setIsOverlayHidden((isHidden) => !isHidden)}
      >
        Hide overlays
      </Button>
      <Button variant="secondary" glyph="↓" onClick={() => navigate({ ...route, name: "export" })}>
        Export
      </Button>
    </>
  );

  return (
    <ScreenFrame
      title={variantLabel}
      trail={roundTrail(route.workspaceId, route.roundId, data.workspace.name)}
      navigate={navigate}
      titleAdornment={titleAdornment}
      actions={actions}
      roundAction={{ workspaceId: route.workspaceId, roundId: route.roundId }}
    >
      <div ref={stageRef} className={styles.stage}>
        <div className={styles.canvasArea}>
          {artwork ? (
            // In the canvas corner, not the top bar, which has no room left for another action.
            <div className={styles.canvasAction}>
              <UseAsReference
                key={variant.id}
                variant={variant}
                label={`R${round.number} ${variantLabel}`}
                workspaceId={route.workspaceId}
                navigate={navigate}
              />
            </div>
          ) : null}
          <InspectCanvas
            artwork={artwork}
            brief={brief}
            variantLabel={variantLabel}
            scale={scale}
            regions={regions}
            selectedRegionId={selectedRegionId}
            draft={draft}
            isMarking={isMarkingActive}
            isOverlayHidden={isOverlayHidden}
            viewportRef={viewportRef}
            artboardRef={artboardRef}
            onViewportScroll={popover.refresh}
            onDraftChange={setDraft}
            onDrawComplete={(rect) => void saveDrawnRegion(rect)}
            onSelectRegion={setSelectedRegionId}
          />
          {lockedReason ? (
            <p className={`${styles.lockNote} ${styles.lockNoteFloating}`} role="note">
              {lockedReason}
            </p>
          ) : null}
          {isMarkingActive && !isOverlayHidden && !selectedRegion ? (
            <MarkingTip isPlacing={draft.kind !== "none"} />
          ) : null}
          {selectedRegion ? (
            <div className={styles.legendDock}>
              <RatingLegend />
            </div>
          ) : null}
        </div>
        <RegionList
          variantLabel={variantLabel}
          artwork={artwork}
          brief={brief}
          regions={regions}
          judgments={data.judgments}
          categories={data.categories}
          selectedRegionId={selectedRegionId}
          removed={removed}
          isLocked={lockedReason !== null}
          errorMessage={
            regionWrites.state.status === "failed" ? `Not saved. ${regionWrites.state.error.message}` : null
          }
          onSelect={setSelectedRegionId}
          onRemove={(regionId) => void removeRegion(regionId)}
          onUndoRemove={() => void undoRemove()}
        />
        {selectedRegion ? (
          <RegionPopover
            ref={popoverRef}
            key={selectedRegion.id}
            region={selectedRegion}
            judgments={data.judgments.filter((judgment) => judgment.regionId === selectedRegion.id)}
            categories={data.categories}
            round={round}
            variantLabel={variantLabel}
            artwork={artwork}
            brief={brief}
            lockedReason={lockedReason}
            position={popover.position}
            onRemove={() => void removeRegion(selectedRegion.id)}
            onDone={closePopover}
          />
        ) : null}
      </div>
    </ScreenFrame>
  );
}

function lockedReasonFor(status: RoundStatus): string | null {
  if (status === "judged") {
    return "Sent to the agent; marks are locked.";
  }
  return status === "rendering" ? "The agent is still rendering this round." : null;
}

function MarkingTip({ isPlacing }: { isPlacing: boolean }) {
  return (
    <p className={styles.tip}>
      Drag a rectangle across any detail. <Kbd>R</Kbd> place <Kbd>←↑↓→</Kbd> move <Kbd>⇧</Kbd> resize{" "}
      <Kbd>↵</Kbd> save <Kbd>ESC</Kbd> {isPlacing ? "cancel" : "back"} <Kbd>P</Kbd> pick <Kbd>X</Kbd> reject
    </p>
  );
}

function describeLoadFailure(error: StudioError): string {
  return error.code === "not-found"
    ? `This design was not found. ${error.message} Go back to the sheet or home.`
    : `The design could not be loaded. ${error.message}`;
}
