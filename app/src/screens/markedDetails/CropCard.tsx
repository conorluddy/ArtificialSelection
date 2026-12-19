import { CropThumb, StarRating } from "@ui";
import { ArtworkCanvas } from "../../components/ArtworkCanvas";
import { polarityOf } from "../../domain/polarity";
import type { Judgment, Region, Round, Variant } from "../../domain/studio.types";
import { RouteLink } from "../../routing/RouteLink";
import type { Navigate } from "../../routing/useRoute";
import styles from "./CropCard.module.css";
import { POLARITY_WORDS, sourceLabel } from "./markedLabels";

// === PUBLIC API ===

export interface CropCardProps {
  region: Region;
  /** The judgments in focus for this group. */
  judgments: readonly Judgment[];
  alsoInTitles: readonly string[];
  variant: Variant | undefined;
  round: Round | undefined;
  categoryNameById: ReadonlyMap<string, string>;
  navigate: Navigate;
}

/** One saved region: its crop (a link to the full design), where it came from and its judgments. */
export function CropCard(props: CropCardProps) {
  const { region, judgments, alsoInTitles, variant, round, categoryNameById } = props;
  const source = sourceLabel(region, variant, round);
  return (
    <article className={styles.card}>
      <RouteLink
        className={styles.cropLink}
        to={{
          name: "inspect",
          workspaceId: region.workspaceId,
          roundId: region.roundId,
          variantId: region.variantId,
        }}
        navigate={props.navigate}
        aria-label={`Open ${source} in the full design`}
      >
        <Crop region={region} variant={variant} round={round} label={source} />
      </RouteLink>
      <div className={styles.body}>
        <span className={styles.source}>
          {source} ↗{region.elementLabel ? ` · ${region.elementLabel.toUpperCase()}` : ""}
          {alsoInTitles.length > 0 ? ` · ALSO IN ${alsoInTitles.join(", ").toUpperCase()}` : ""}
        </span>
        {judgments.length === 0 ? (
          <p className={styles.awaiting}>Awaiting review. Nothing rated or noted yet.</p>
        ) : null}
        <ul className={styles.judgments}>
          {judgments.map((judgment) => {
            const categoryName = judgment.categoryId
              ? (categoryNameById.get(judgment.categoryId) ?? "Category")
              : "No category";
            return (
              <li key={judgment.id} className={styles.judgment}>
                <StarRating value={judgment.rating} density="list" isReadOnly label={categoryName} />
                <span className={styles.text}>
                  <span className={styles.polarity}>{POLARITY_WORDS[polarityOf(judgment.rating)]}</span>
                  {judgment.note ? <span className={styles.note}>{judgment.note}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </article>
  );
}

// === PRIVATE HELPERS ===

const CROP_MAX_WIDTH_PX = 200;
const CROP_MAX_HEIGHT_PX = 120;

function Crop({
  region,
  variant,
  round,
  label,
}: {
  region: Region;
  variant: Variant | undefined;
  round: Round | undefined;
  label: string;
}) {
  if (!variant || !round) {
    return <CropThumb isPadded heightPx={CROP_MAX_HEIGHT_PX} label="NOT DRAWN" isHatched />;
  }
  const { rect } = region;
  const displayWidthPx = Math.min(CROP_MAX_WIDTH_PX, (CROP_MAX_HEIGHT_PX * rect.widthPx) / rect.heightPx);
  return (
    <div className={styles.artboard}>
      <ArtworkCanvas
        artwork={variant.artwork}
        brief={round.inputs.brief}
        crop={rect}
        displayWidthPx={Math.round(displayWidthPx)}
        label={`Crop ${label}`}
      />
    </div>
  );
}
