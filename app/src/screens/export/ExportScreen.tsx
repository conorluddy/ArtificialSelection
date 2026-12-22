import { Button } from "@ui";
import { type ReactNode, useEffect } from "react";
import { ArtworkCanvas } from "../../components/ArtworkCanvas";
import { asId, type RoundId, type VariantId, type WorkspaceId } from "../../domain/ids";
import { fail, type Result } from "../../domain/result";
import type { Round, Variant, Workspace } from "../../domain/studio.types";
import { RouteLink } from "../../routing/RouteLink";
import type { Route } from "../../routing/route.types";
import type { Navigate } from "../../routing/useRoute";
import { useStudioQuery } from "../../services/useStudioQuery";
import type { StudioRepository } from "../../session/repository.types";
import { ScreenFrame } from "../../shell/ScreenFrame";
import { type Crumb, roundTrail } from "../../shell/trail";
import type { ScreenProps } from "../screen.types";
import styles from "./ExportScreen.module.css";
import { type DownloadState, exportFileName, useDownloadImage } from "./useDownloadImage";

const PREVIEW_MAX_WIDTH_PX = 480;

interface ExportSubject {
  workspace: Workspace;
  round: Round;
  variant: Variant;
}

// === PUBLIC API ===

/** Canvas screen: 09 Export: the rendered image, as is. */
export function ExportScreen({ route, navigate }: ScreenProps<"export">) {
  const ids = pickIds(route);
  const subject = useStudioQuery(
    (repository) => loadSubject(repository, ids.workspaceId, ids.roundId, ids.variantId),
    [ids.workspaceId, ids.roundId, ids.variantId],
  );
  const inspectRoute: Route = { name: "inspect", ...ids };
  const sheetRoute: Route = { name: "sheet", workspaceId: ids.workspaceId, roundId: ids.roundId };

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        navigate(inspectRoute);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  });

  if (subject.status === "loading") {
    return (
      <Frame navigate={navigate} trail={roundTrail(ids.workspaceId, ids.roundId)}>
        <p className={styles.status} role="status">
          LOADING…
        </p>
      </Frame>
    );
  }
  if (subject.status === "failed") {
    return (
      <Frame navigate={navigate} trail={roundTrail(ids.workspaceId, ids.roundId)}>
        <Unavailable heading="◇ NOT FOUND" message={subject.error.message}>
          <RouteLink to={sheetRoute} navigate={navigate}>
            Back to the sheet
          </RouteLink>
        </Unavailable>
      </Frame>
    );
  }
  const { workspace, round, variant } = subject.value;
  const label = `V-${String(variant.number).padStart(2, "0")}`;
  return (
    <Frame
      navigate={navigate}
      trail={[...roundTrail(ids.workspaceId, ids.roundId, workspace.name), { label, to: inspectRoute }]}
    >
      <ExportView
        workspace={workspace}
        round={round}
        variant={variant}
        label={label}
        navigate={navigate}
        inspectRoute={inspectRoute}
      />
    </Frame>
  );
}

// === PRIVATE COMPONENTS ===

function Frame({
  navigate,
  trail,
  children,
}: {
  navigate: Navigate;
  trail: readonly Crumb[];
  children: ReactNode;
}) {
  return (
    <ScreenFrame title="Export" trail={trail} navigate={navigate}>
      <div className={styles.layout}>{children}</div>
    </ScreenFrame>
  );
}

function Unavailable({
  heading,
  message,
  children,
}: {
  heading: string;
  message: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.centered} role="alert">
      <span className={styles.noticeTitle}>{heading}</span>
      <span>{message}</span>
      {children}
    </div>
  );
}

interface ExportViewProps {
  workspace: Workspace;
  round: Round;
  variant: Variant;
  label: string;
  navigate: Navigate;
  inspectRoute: Route;
}

function ExportView({ workspace, round, variant, label, navigate, inspectRoute }: ExportViewProps) {
  const { state, download } = useDownloadImage();
  const { widthPx, heightPx } = workspace.brief.canvas;
  const fileName = exportFileName({
    sessionTitle: workspace.name,
    roundNumber: round.number,
    variantNumber: variant.number,
    imageUrl: variant.artwork.imageUrl,
  });
  const startDownload = () => download(variant.artwork.imageUrl, fileName);
  const format = fileName.split(".").pop()?.toUpperCase() ?? "PNG";
  const previewWidthPx = Math.min(PREVIEW_MAX_WIDTH_PX, Math.round((widthPx / heightPx) * 600));

  return (
    <>
      <div className={styles.stage}>
        <div className={styles.backing}>
          <ArtworkCanvas
            artwork={variant.artwork}
            brief={workspace.brief}
            displayWidthPx={previewWidthPx}
            label={`${label} composition`}
          />
        </div>
      </div>
      <section className={styles.panel} aria-label="Export image">
        <div className={styles.panelHeader}>
          <span className={`${styles.eyebrow} ${styles.strong}`}>EXPORT IMAGE</span>
          <RouteLink
            to={inspectRoute}
            navigate={navigate}
            className={styles.closeLink}
            aria-label={`Back to ${label}`}
          >
            ESC ×
          </RouteLink>
        </div>
        <div className={styles.panelBody}>
          <div>
            <span className={styles.eyebrow}>COMPOSITION ONLY</span>
            <p>The image the agent rendered, as it is. Outlines, stars and notes are never part of it.</p>
          </div>
          <dl className={styles.facts}>
            <dt>VARIANT</dt>
            <dd>
              {label} · R{round.number}
            </dd>
            <dt>SIZE</dt>
            <dd>
              {widthPx} × {heightPx} PX
            </dd>
            <dt>FORMAT</dt>
            <dd>{format}</dd>
            <dt>FILE</dt>
            <dd>{fileName}</dd>
          </dl>
          <div className={styles.spacer} />
          <DownloadFeedback state={state} onRetry={startDownload} />
        </div>
        <div className={styles.panelFooter}>
          <Button
            variant="primary"
            glyph="↓"
            isFullWidth
            disabled={state.status === "working"}
            onClick={startDownload}
          >
            {state.status === "working" ? "Preparing…" : "Download image"}
          </Button>
        </div>
      </section>
    </>
  );
}

function DownloadFeedback({ state, onRetry }: { state: DownloadState; onRetry: () => void }) {
  return (
    <div aria-live="polite">
      {state.status === "working" && <p className={styles.status}>FETCHING THE IMAGE…</p>}
      {state.status === "done" && <p className={styles.status}>◆ DOWNLOADED</p>}
      {state.status === "failed" && (
        <div className={styles.notice} role="alert">
          <span className={styles.noticeTitle}>◇ EXPORT FAILED</span>
          <span>{state.error.message}</span>
          <Button variant="text" glyph="↻" onClick={onRetry}>
            Retry export
          </Button>
        </div>
      )}
    </div>
  );
}

// === PRIVATE HELPERS ===

function pickIds(route: { workspaceId: string; roundId: string; variantId: string }) {
  return {
    workspaceId: asId<WorkspaceId>(route.workspaceId),
    roundId: asId<RoundId>(route.roundId),
    variantId: asId<VariantId>(route.variantId),
  };
}

async function loadSubject(
  repository: StudioRepository,
  workspaceId: WorkspaceId,
  roundId: RoundId,
  variantId: VariantId,
): Promise<Result<ExportSubject>> {
  const workspace = await repository.getWorkspace(workspaceId);
  if (!workspace.ok) {
    return workspace;
  }
  const round = await repository.getRound(roundId);
  if (!round.ok) {
    return round;
  }
  if (round.value.workspaceId !== workspaceId) {
    return fail("not-found", "That round belongs to a different workspace.");
  }
  const variants = await repository.listVariants(roundId);
  if (!variants.ok) {
    return variants;
  }
  const variant = variants.value.find((candidate) => candidate.id === variantId);
  if (!variant) {
    return fail("not-found", "That variant is not in this round.");
  }
  return { ok: true, value: { workspace: workspace.value, round: round.value, variant } };
}
