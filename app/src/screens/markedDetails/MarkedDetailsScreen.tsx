import { Button } from "@ui";
import { useEffect, useLayoutEffect, useMemo } from "react";
import type { WorkspaceId } from "../../domain/ids";
import type { StudioError } from "../../domain/result";
import { RouteLink } from "../../routing/RouteLink";
import type { Navigate } from "../../routing/useRoute";
import { useStudioServices } from "../../services/StudioServices";
import { useStudioQuery } from "../../services/useStudioQuery";
import { RoundAction } from "../../shell/RoundAction";
import { ScreenFrame } from "../../shell/ScreenFrame";
import type { ScreenProps } from "../screen.types";
import { CropCard } from "./CropCard";
import { loadMarkedData, type MarkedData } from "./loadMarkedData";
import styles from "./MarkedDetailsScreen.module.css";
import { MarkedFilterBar } from "./MarkedFilterBar";
import { padNumber, pluralise } from "./markedLabels";
import { buildMarkedOverview, DEFAULT_FILTERS } from "./markedOverview";
import { useMarkedViewState } from "./useMarkedViewState";

// === PUBLIC API ===

/** Canvas screen: 06 Marked details. */
export function MarkedDetailsScreen({ route, navigate }: ScreenProps<"marked">) {
  const { workspaceId } = route;
  const query = useStudioQuery(
    (repository) => loadMarkedData(repository, workspaceId as WorkspaceId),
    [workspaceId],
  );
  const { revision } = useStudioServices();

  if (query.status === "loading") {
    return (
      <ScreenFrame title="Marked details" navigate={navigate}>
        <p className={styles.message} role="status">
          Loading marked details…
        </p>
      </ScreenFrame>
    );
  }
  if (query.status === "failed") {
    return (
      <ScreenFrame title="Marked details" navigate={navigate}>
        <LoadFailure error={query.error} onRetry={revision.bump} />
      </ScreenFrame>
    );
  }
  return <MarkedOverviewView data={query.value} navigate={navigate} />;
}

// === PRIVATE HELPERS ===

function LoadFailure({ error, onRetry }: { error: StudioError; onRetry: () => void }) {
  return (
    <div className={styles.screen} role="alert">
      <p className={styles.message}>
        {error.code === "not-found"
          ? "This session could not be found."
          : `Marked details could not be loaded. ${error.message}`}
      </p>
      {error.code === "not-found" ? null : (
        <div>
          <Button variant="secondary" glyph="↻" onClick={onRetry}>
            RETRY
          </Button>
        </div>
      )}
    </div>
  );
}

function MarkedOverviewView({ data, navigate }: { data: MarkedData; navigate: Navigate }) {
  const { workspace, regions, judgments, categories, rounds, variants } = data;
  const { filters, setFilters, savedScrollPx, saveScrollPx } = useMarkedViewState(workspace.id);

  useLayoutEffect(() => {
    if (savedScrollPx > 0) {
      window.scrollTo(0, savedScrollPx);
    }
  }, [savedScrollPx]);
  useEffect(() => {
    const remember = () => saveScrollPx(window.scrollY);
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, [saveScrollPx]);

  const overview = useMemo(
    () => buildMarkedOverview({ regions, judgments, categories, rounds, filters }),
    [regions, judgments, categories, rounds, filters],
  );
  const lookups = useMemo(
    () => ({
      variantById: new Map(variants.map((variant) => [variant.id, variant])),
      roundById: new Map(rounds.map((round) => [round.id, round])),
      regionById: new Map(regions.map((region) => [region.id, region])),
      categoryNameById: new Map(categories.map((category) => [category.id as string, category.name])),
    }),
    [variants, rounds, regions, categories],
  );

  const latestRound = [...rounds].sort((first, second) => second.number - first.number)[0] ?? null;
  const sheetRoundId = latestRound?.id ?? null;

  const { totals } = overview;
  return (
    <ScreenFrame
      title="Marked details"
      navigate={navigate}
      actions={
        <>
          {sheetRoundId ? (
            <RouteLink
              className={styles.sheetLink}
              to={{ name: "sheet", workspaceId: workspace.id, roundId: sheetRoundId }}
              navigate={navigate}
            >
              SHEET
            </RouteLink>
          ) : null}
          <RoundAction workspaceId={workspace.id} navigate={navigate} />
          <span className={styles.topCounts}>
            {pluralise(totals.regionCount, "REGION")} · {pluralise(totals.judgmentCount, "JUDGMENT")} ·{" "}
            {padNumber(totals.awaitingReviewCount)} AWAITING REVIEW
          </span>
        </>
      }
    >
      <div className={styles.screen}>
        {regions.length === 0 ? (
          <p className={styles.message}>
            Nothing marked yet. Open a design from a sheet, then click an element or drag across a detail to
            save it here with a rating or a note.
          </p>
        ) : (
          <>
            <MarkedFilterBar
              filters={filters}
              categories={categories}
              rounds={rounds}
              onChange={setFilters}
            />
            <div className={styles.groups}>
              {overview.groups.length === 0 ? (
                <FilteredEmpty
                  onReset={() => setFilters({ ...DEFAULT_FILTERS, browseBy: filters.browseBy })}
                />
              ) : null}
              {overview.groups.map((group) => (
                <section key={group.key} className={styles.group} aria-label={group.title}>
                  <div className={styles.groupHeader}>
                    <h2 className={styles.groupTitle}>{group.title}</h2>
                    <span className={styles.counts}>
                      {pluralise(group.cards.length, "REGION")}
                      {group.judgmentCount > 0
                        ? ` · ${pluralise(group.judgmentCount, "JUDGMENT")} SHOWN`
                        : ""}
                    </span>
                  </div>
                  <ul className={styles.grid}>
                    {group.cards.map((card) => (
                      <li key={card.region.id}>
                        <CropCard
                          {...card}
                          variant={lookups.variantById.get(card.region.variantId)}
                          round={lookups.roundById.get(card.region.roundId)}
                          categoryNameById={lookups.categoryNameById}
                          navigate={navigate}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </ScreenFrame>
  );
}

function FilteredEmpty({ onReset }: { onReset: () => void }) {
  return (
    <div>
      <p className={styles.message}>Nothing matches these filters.</p>
      <Button variant="text" onClick={onReset}>
        CLEAR FILTERS
      </Button>
    </div>
  );
}
