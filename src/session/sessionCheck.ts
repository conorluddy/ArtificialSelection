import { roundDirectoryName, SESSION_ID_PATTERN, SESSION_PATHS } from "./contract.js";
import type { JudgmentRecord } from "./records.js";
import { maxVariantsFor } from "./roundStatus.js";
import type { LoadedRound, LoadedSession, SessionIssue, SessionIssueCode } from "./session.types.js";

// Cross-file rules a per-file schema cannot express. Pure: the caller reads the folder and schema-checks each file
// first (documents that failed are absent and not re-reported), and reports missing required files itself.

// === PUBLIC API ===

export function checkSession(session: LoadedSession): SessionIssue[] {
  const issues: SessionIssue[] = [];
  if (!SESSION_ID_PATTERN.test(session.id)) {
    issues.push(
      issue(
        "STUDIO_SESSION_ID",
        `Session folder "${session.id}" is not a valid session ID.`,
        "",
        "",
        "Use lowercase letters, digits, - and _, starting with a letter or digit, at most 80 characters.",
      ),
    );
  }
  issues.push(...referenceIssues(session));
  const earlierJudgmentIds = new Set<string>();
  session.rounds.forEach((loaded, index) => {
    issues.push(...roundIssues(session, loaded, index, earlierJudgmentIds));
    for (const judgment of loaded.judgments?.judgments ?? []) {
      earlierJudgmentIds.add(judgment.id);
    }
  });
  return issues;
}

// === PRIVATE HELPERS ===

function referenceIssues(session: LoadedSession): SessionIssue[] {
  const file = SESSION_PATHS.referenceManifest;
  const issues: SessionIssue[] = [];
  const seen = new Set<string>();
  session.references?.references.forEach((entry, index) => {
    const path = `/references/${index}`;
    if (seen.has(entry.id)) {
      issues.push(
        issue(
          "STUDIO_REFERENCE_DUPLICATE",
          `Reference ID "${entry.id}" appears more than once.`,
          file,
          `${path}/id`,
          "Give each reference its own ID.",
        ),
      );
    }
    seen.add(entry.id);
    const actual = session.referenceFiles.get(entry.file);
    if (actual === undefined) {
      issues.push(
        issue(
          "STUDIO_REFERENCE_MISSING",
          `Reference "${entry.id}" points at references/${entry.file}, which does not exist.`,
          file,
          `${path}/file`,
          "Copy the file back into references/, or remove the entry.",
        ),
      );
    } else if (actual !== entry.sha256) {
      issues.push(
        issue(
          "STUDIO_REFERENCE_CHANGED",
          `references/${entry.file} no longer matches the sha256 recorded for "${entry.id}".`,
          file,
          `${path}/sha256`,
          "Restore the original file, or add the new one as a separate reference so its provenance stays true.",
        ),
      );
    }
  });
  return issues;
}

function roundIssues(
  session: LoadedSession,
  loaded: LoadedRound,
  index: number,
  earlierJudgmentIds: ReadonlySet<string>,
): SessionIssue[] {
  const file = roundFile(loaded.directory, SESSION_PATHS.roundFile);
  const issues: SessionIssue[] = [];
  const expectedDirectory = roundDirectoryName(index + 1);
  if (loaded.directory !== expectedDirectory) {
    issues.push(
      issue(
        "STUDIO_ROUND_SEQUENCE",
        `Round folder rounds/${loaded.directory} is out of sequence; expected rounds/${expectedDirectory}.`,
        file,
        "",
        "Number round folders 01, 02, 03 … with no gaps.",
      ),
    );
  }
  const round = loaded.round;
  if (!round) {
    return issues;
  }
  if (roundDirectoryName(round.number) !== loaded.directory) {
    issues.push(
      issue(
        "STUDIO_ROUND_NUMBER",
        `round.json says round ${round.number} but lives in rounds/${loaded.directory}.`,
        file,
        "/number",
        `Set number to ${Number(loaded.directory)}.`,
      ),
    );
  }
  const isLatest = index === session.rounds.length - 1;
  if (!isLatest && round.status !== "judged") {
    issues.push(
      issue(
        "STUDIO_ROUND_OPEN",
        `Round ${round.number} is ${round.status} but a later round exists.`,
        file,
        "/status",
        "Only the latest round may be open; the person sends a round to the agent before the next starts.",
      ),
    );
  }
  if (session.brief && round.max_variants > maxVariantsFor(session.brief)) {
    issues.push(
      issue(
        "STUDIO_ROUND_LIMIT",
        `Round ${round.number} allows ${round.max_variants} variants but the brief allows ${maxVariantsFor(session.brief)}.`,
        file,
        "/max_variants",
        "Copy max_variants from the brief when the round starts.",
      ),
    );
  }
  if (round.variant_count > round.max_variants) {
    issues.push(
      issue(
        "STUDIO_ROUND_LIMIT",
        `Round ${round.number} records ${round.variant_count} variants, over its limit of ${round.max_variants}.`,
        file,
        "/variant_count",
        "Keep the strongest variants and remove the rest.",
      ),
    );
  }
  if (round.status !== "rendering" && loaded.variants.length !== round.variant_count) {
    issues.push(
      issue(
        "STUDIO_VARIANT_COUNT",
        `Round ${round.number} records ${round.variant_count} variants but variants/ holds ${loaded.variants.length}.`,
        file,
        "/variant_count",
        "Make variant_count match the variant JSON files on disk.",
      ),
    );
  }
  issues.push(...variantIssues(loaded, earlierJudgmentIds), ...judgmentIssues(loaded));
  return issues;
}

function variantIssues(loaded: LoadedRound, earlierJudgmentIds: ReadonlySet<string>): SessionIssue[] {
  const issues: SessionIssue[] = [];
  const numbers = new Set<number>();
  for (const { fileId, variant } of loaded.variants) {
    if (!variant) {
      continue;
    }
    const file = roundFile(loaded.directory, `${SESSION_PATHS.variants}/${fileId}.json`);
    if (variant.id !== fileId) {
      issues.push(
        issue(
          "STUDIO_VARIANT_ID",
          `Variant id "${variant.id}" does not match its file name ${fileId}.json.`,
          file,
          "/id",
          `Set id to "${fileId}" or rename the file.`,
        ),
      );
    }
    if (numbers.has(variant.number)) {
      issues.push(
        issue(
          "STUDIO_VARIANT_NUMBER",
          `Variant number ${variant.number} is used twice in round ${loaded.directory}.`,
          file,
          "/number",
          "Give each variant its own position on the sheet.",
        ),
      );
    }
    numbers.add(variant.number);
    if (!loaded.files.has(variant.image)) {
      issues.push(
        issue(
          "STUDIO_VARIANT_IMAGE",
          `Image ${variant.image} for variant "${variant.id}" is not in the round folder.`,
          file,
          "/image",
          "Render the image, or point image at the file relative to the round folder.",
        ),
      );
    }
    variant.responds_to.forEach((judgmentId, index) => {
      if (!earlierJudgmentIds.has(judgmentId)) {
        issues.push(
          issue(
            "STUDIO_VARIANT_RESPONDS_TO",
            `Variant "${variant.id}" responds to judgment "${judgmentId}", which no earlier round holds.`,
            file,
            `/responds_to/${index}`,
            "Cite judgment IDs from an earlier round's judgments.json.",
          ),
        );
      }
    });
  }
  return issues;
}

function judgmentIssues(loaded: LoadedRound): SessionIssue[] {
  const { round, judgments } = loaded;
  const file = roundFile(loaded.directory, SESSION_PATHS.judgmentsFile);
  if (!round) {
    return [];
  }
  if (!judgments) {
    return round.status === "judged" && !loaded.files.has(SESSION_PATHS.judgmentsFile)
      ? [
          issue(
            "STUDIO_JUDGMENTS_LOCK",
            `Round ${round.number} is judged but has no judgments.json.`,
            file,
            "",
            "Write a locked judgments.json, even an empty one, when the person sends the round.",
          ),
        ]
      : [];
  }
  const issues: SessionIssue[] = [];
  if (judgments.round !== round.number) {
    issues.push(
      issue(
        "STUDIO_JUDGMENTS_ROUND",
        `judgments.json is for round ${judgments.round} but lives in round ${round.number}.`,
        file,
        "/round",
        `Set round to ${round.number}.`,
      ),
    );
  }
  if (round.status === "rendering") {
    issues.push(
      issue(
        "STUDIO_JUDGMENTS_EARLY",
        `Round ${round.number} is still rendering but already has judgments.`,
        file,
        "",
        "Judgments start once the round is ready; move them to the round they were made on.",
      ),
    );
  }
  if (round.status === "judged" && !judgments.locked) {
    issues.push(
      issue(
        "STUDIO_JUDGMENTS_LOCK",
        `Round ${round.number} is judged but its judgments are not locked.`,
        file,
        "/locked",
        "Set locked to true; a judged round's judgments are final.",
      ),
    );
  }
  if (round.status === "ready" && judgments.locked) {
    issues.push(
      issue(
        "STUDIO_JUDGMENTS_LOCK",
        `Round ${round.number} is ready but its judgments are locked.`,
        file,
        "/locked",
        "Lock judgments only when the round is marked judged.",
      ),
    );
  }
  const variantIds = new Set(loaded.variants.map(({ fileId }) => fileId));
  const regionIds = new Set<string>();
  judgments.regions.forEach((region, index) => {
    if (regionIds.has(region.id)) {
      issues.push(
        issue(
          "STUDIO_JUDGMENTS_DUPLICATE",
          `Region ID "${region.id}" appears more than once.`,
          file,
          `/regions/${index}/id`,
          "Give each region its own ID.",
        ),
      );
    }
    regionIds.add(region.id);
    if (!variantIds.has(region.variant_id)) {
      issues.push(
        issue(
          "STUDIO_JUDGMENTS_REFERENCE",
          `Region "${region.id}" marks variant "${region.variant_id}", which is not in this round.`,
          file,
          `/regions/${index}/variant_id`,
          "Point the region at a variant in this round's variants/.",
        ),
      );
    }
  });
  const judgmentIds = new Set<string>();
  judgments.judgments.forEach((judgment, index) => {
    if (judgmentIds.has(judgment.id)) {
      issues.push(
        issue(
          "STUDIO_JUDGMENTS_DUPLICATE",
          `Judgment ID "${judgment.id}" appears more than once.`,
          file,
          `/judgments/${index}/id`,
          "Give each judgment its own ID.",
        ),
      );
    }
    judgmentIds.add(judgment.id);
    if (!regionIds.has(judgment.region_id)) {
      issues.push(
        issue(
          "STUDIO_JUDGMENTS_REFERENCE",
          `Judgment "${judgment.id}" is about region "${judgment.region_id}", which is not in this file.`,
          file,
          `/judgments/${index}/region_id`,
          "Point the judgment at a region listed in regions.",
        ),
      );
    }
    issues.push(...attachmentIssues(loaded, judgment, `/judgments/${index}/attachments`));
  });
  const flaggedVariantIds = new Set<string>();
  (judgments.flags ?? []).forEach((flag, index) => {
    if (flaggedVariantIds.has(flag.variant_id)) {
      issues.push(
        issue(
          "STUDIO_JUDGMENTS_DUPLICATE",
          `Variant "${flag.variant_id}" has more than one flag.`,
          file,
          `/flags/${index}/variant_id`,
          "Keep one flag per variant: pick or reject.",
        ),
      );
    }
    flaggedVariantIds.add(flag.variant_id);
    if (!variantIds.has(flag.variant_id)) {
      issues.push(
        issue(
          "STUDIO_JUDGMENTS_REFERENCE",
          `A flag is on variant "${flag.variant_id}", which is not in this round.`,
          file,
          `/flags/${index}/variant_id`,
          "Point the flag at a variant in this round's variants/, or remove it.",
        ),
      );
    }
  });
  return issues;
}

/** Every image a judgment cites is in the round's attachments folder and still has the content it is named for. */
function attachmentIssues(loaded: LoadedRound, judgment: JudgmentRecord, path: string): SessionIssue[] {
  const file = roundFile(loaded.directory, SESSION_PATHS.judgmentsFile);
  const folder = `${SESSION_PATHS.rounds}/${loaded.directory}/${SESSION_PATHS.attachments}`;
  return (judgment.attachments ?? []).flatMap((attachment, index) => {
    const actual = loaded.attachmentFiles.get(attachment.file);
    if (actual === undefined) {
      return [
        issue(
          "STUDIO_ATTACHMENT_MISSING",
          `Judgment "${judgment.id}" cites ${folder}/${attachment.file}, which does not exist.`,
          file,
          `${path}/${index}/file`,
          "Put the image back, or remove it from the judgment's attachments.",
        ),
      ];
    }
    // The name is the sha256 of the content it was stored with, then the format.
    if (!attachment.file.startsWith(`${actual}.`)) {
      return [
        issue(
          "STUDIO_ATTACHMENT_CHANGED",
          `${folder}/${attachment.file} no longer has the content it is named for.`,
          file,
          `${path}/${index}/file`,
          "Restore the original image; the file name is the sha256 of its content.",
        ),
      ];
    }
    return [];
  });
}

function roundFile(directory: string, name: string): string {
  return `${SESSION_PATHS.rounds}/${directory}/${name}`;
}

function issue(
  code: SessionIssueCode,
  message: string,
  file: string,
  path: string,
  suggestion: string,
): SessionIssue {
  return { code, message, retryable: false, file, path, suggestion };
}
