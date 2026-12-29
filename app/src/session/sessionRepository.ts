import {
  ATTACHMENT_REFUSALS,
  DEFAULT_CATEGORIES,
  DEFAULT_MAX_VARIANTS,
  MAX_ATTACHMENTS_PER_JUDGMENT,
} from "@session/contract";
import type { CategoriesRecord, JudgmentsRecord, ReferenceEntry, SessionBrief } from "@session/records";
import { emptyJudgments, ensureJudgmentsEditable } from "@session/roundStatus";
import type { SessionIssue } from "@session/session.types";
import { asId, type VariantId, type WorkspaceId } from "../domain/ids";
import { fail, type Result, succeed } from "../domain/result";
import type { Attachment, Category, Judgment, Region, VariantFlag, Workspace } from "../domain/studio.types";
import { withCategoriesFromJudgments } from "./categoryStore";
import { createJudgmentSaves, type JudgmentSaves } from "./judgmentSaves";
import type { AddedReference, Mutation, ReferenceDetails, StudioRepository } from "./repository.types";
import type { SessionClient } from "./sessionClient";
import {
  fromCategories,
  fromJudgment,
  fromRegion,
  type LoadedRoundDocument,
  parseVariantId,
  toAttachment,
  toBrief,
  toCategory,
  toJudgment,
  toReference,
  toRegion,
  toRound,
  toVariant,
  variantIdOf,
} from "./sessionMapping";

// One open session: the server's documents held in memory, read through the StudioRepository contract.
// `refresh` reloads from the server (on open and on every change event); edits to a ready round's judgments apply
// here at once and are saved by JudgmentSaves. A category edit is one write of the whole list to categories.json;
// the list changes here only once the server has accepted it.

// === TYPES ===

export interface SessionRepository extends StudioRepository {
  sessionId: WorkspaceId;
  saves: JudgmentSaves;
  /** What the last refresh found wrong with the session folder; empty when it is valid. */
  issues(): readonly SessionIssue[];
  /** Reloads the session. Rounds with unsaved edits keep the local judgments. */
  refresh(): Promise<Result<void>>;
}

export interface SessionRepositoryOptions {
  sessionId: WorkspaceId;
  client: SessionClient;
  /** A list an older page left in this browser, used until the folder has its own. */
  legacyCategories?: readonly Category[] | null;
  now?: () => string;
  saveDelayMs?: number;
}

// === PUBLIC API ===

export function createSessionRepository(options: SessionRepositoryOptions): SessionRepository {
  const { sessionId, client } = options;
  const now = options.now ?? (() => new Date().toISOString());
  let brief: SessionBrief | null = null;
  let referenceEntries: readonly ReferenceEntry[] = [];
  let rounds: LoadedRoundDocument[] = [];
  let issues: readonly SessionIssue[] = [];
  let folderCategories: CategoriesRecord | null = null;
  /** Counts accepted category writes, so a refresh that began before one does not put the older list back. */
  let categoryWriteCount = 0;
  let pendingCategoryWrite: Promise<unknown> = Promise.resolve();

  const findRound = (directory: string) => rounds.find((round) => round.directory === directory);
  const judgmentsOf = (round: LoadedRoundDocument) => round.judgments ?? emptyJudgments(round.round.number);
  const saves = createJudgmentSaves({
    read: (directory) => {
      const round = findRound(directory);
      if (!round) {
        throw new Error(`judgmentSaves: round ${directory} is not loaded.`);
      }
      return judgmentsOf(round);
    },
    put: (directory, judgments) => client.putJudgments(sessionId, directory, judgments),
    ...(options.saveDelayMs === undefined ? {} : { delayMs: options.saveDelayMs }),
  });

  const requireBrief = (): Result<SessionBrief> =>
    brief ? succeed(brief) : fail("not-found", `Session ${sessionId} is not loaded.`);
  const domainBrief = (loaded: SessionBrief) => toBrief(loaded, DEFAULT_MAX_VARIANTS);
  const allRegions = () =>
    rounds.flatMap((round) =>
      judgmentsOf(round).regions.map((region) => ({
        round,
        region: toRegion(sessionId, round.directory, region),
      })),
    );
  /** A snapshot from another browser may name a known category under another ID; match it by name. */
  const allJudgments = () => {
    const known = categoryList();
    const categoryIdOf = (snapshot: { id: string; name: string }) =>
      (
        known.find((category) => category.id === snapshot.id) ??
        known.find((category) => category.name.toLowerCase() === snapshot.name.toLowerCase())
      )?.id ?? null;
    return rounds.flatMap((round) =>
      judgmentsOf(round).judgments.map((judgment) => ({
        round,
        judgment: {
          ...toJudgment(sessionId, judgment, (file) =>
            client.attachmentImageUrl(sessionId, round.directory, file),
          ),
          categoryId: judgment.category ? categoryIdOf(judgment.category) : null,
        },
      })),
    );
  };
  /** The folder's list; without one, the list an older page kept in this browser; without that, the defaults. */
  const storedCategories = (): readonly Category[] =>
    folderCategories
      ? folderCategories.categories.map((record) => toCategory(sessionId, record))
      : (options.legacyCategories ??
        DEFAULT_CATEGORIES.map((category) => toCategory(sessionId, { ...category, archived: false })));
  const categoryList = () =>
    withCategoriesFromJudgments(
      storedCategories(),
      sessionId,
      rounds.flatMap((round) => judgmentsOf(round).judgments.flatMap((judgment) => judgment.category ?? [])),
    );

  /**
   * Changes the list and writes the whole of it to the folder. Changes run one at a time, each on the list the
   * one before left, so two made close together both land. A refused write changes nothing here.
   */
  const changeCategories = <T>(
    change: (list: readonly Category[]) => Result<{ list: readonly Category[]; data: T }>,
  ): Promise<Result<T>> => {
    const write = pendingCategoryWrite.then(async (): Promise<Result<T>> => {
      const changed = change(categoryList());
      if (!changed.ok) {
        return changed;
      }
      const saved = await client.putCategories(sessionId, fromCategories(changed.value.list));
      if (!saved.ok) {
        return saved;
      }
      folderCategories = saved.value;
      categoryWriteCount += 1;
      return succeed(changed.value.data);
    });
    pendingCategoryWrite = write;
    return write;
  };

  /** Applies an edit to a ready round's judgments, then queues the save. */
  const editJudgments = <T>(
    round: LoadedRoundDocument,
    edit: (judgments: JudgmentsRecord) => {
      judgments: JudgmentsRecord;
      data: T;
      mutation: Omit<Mutation<T>, "data">;
    },
  ): Result<Mutation<T>> => {
    const editable = ensureJudgmentsEditable(round.round);
    if (!editable.ok) {
      return fail("locked", editable.error.message);
    }
    const result = edit(judgmentsOf(round));
    round.judgments = result.judgments;
    saves.schedule(round.directory);
    return succeed({ data: result.data, ...result.mutation });
  };

  const domainReference = (entry: ReferenceEntry) =>
    toReference(entry, client.referenceImageUrl(sessionId, entry.file));
  /** Puts a reference the server answered with into the list, in place of the one with its id or at the end. */
  const keepReference = (entry: ReferenceEntry) => {
    referenceEntries = referenceEntries.some((existing) => existing.id === entry.id)
      ? referenceEntries.map((existing) => (existing.id === entry.id ? entry : existing))
      : [...referenceEntries, entry];
  };

  /** After an image or a variant went in as a guide with no note: give it what the person chose. */
  const withDetails = async (
    posted: Result<{ reference: ReferenceEntry; created: boolean }>,
    details: ReferenceDetails,
  ): Promise<Result<Mutation<AddedReference>>> => {
    if (!posted.ok) {
      return posted;
    }
    let entry = posted.value.reference;
    if (posted.value.created) {
      keepReference(entry);
      if (details.role !== entry.role || (details.note ?? "").trim() !== "") {
        // The reference is in; if this fails it stays, as a guide with no note, for the person to edit.
        const detailed = await client.putReference(sessionId, entry.id, { ...details, retired: false });
        if (!detailed.ok) {
          return detailed;
        }
        entry = detailed.value.reference;
        keepReference(entry);
      }
    }
    return succeed({
      data: { reference: domainReference(entry), isNew: posted.value.created },
      changes: posted.value.created ? [{ action: "created", record: "reference", id: entry.id }] : [],
      warnings: [],
    });
  };

  const regionOwner = (regionId: string) => allRegions().find((entry) => entry.region.id === regionId);

  const repository: SessionRepository = {
    sessionId,
    saves,
    issues: () => issues,

    async refresh() {
      const categoryWritesBefore = categoryWriteCount;
      const session = await client.fetchSession(sessionId);
      if (!session.ok) {
        return session;
      }
      const directories = session.value.rounds.map((round) => String(round.number).padStart(2, "0"));
      const documents = await Promise.all(
        directories.map((directory) => client.fetchRound(sessionId, directory)),
      );
      const loaded: LoadedRoundDocument[] = [];
      for (const [index, document] of documents.entries()) {
        if (!document.ok) {
          return document;
        }
        const directory = directories[index] ?? "";
        const local = findRound(directory);
        const keepLocal = local && saves.hasUnsaved(directory) && document.value.round.status === "ready";
        loaded.push({
          ...document.value,
          directory,
          judgments: keepLocal ? local.judgments : document.value.judgments,
        });
      }
      brief = session.value.brief;
      issues = session.value.issues;
      if (categoryWriteCount === categoryWritesBefore) {
        folderCategories = session.value.categories;
      }
      referenceEntries = session.value.references?.references ?? [];
      rounds = loaded;
      return succeed(undefined);
    },

    async getWorkspace(id) {
      const loaded = requireBrief();
      if (!loaded.ok) {
        return loaded;
      }
      if (id !== sessionId) {
        return fail("not-found", `This studio has session ${sessionId} open, not ${id}.`);
      }
      return succeed(
        workspaceOf(
          sessionId,
          loaded.value,
          referenceEntries.map(domainReference),
          categoryList().map((category) => category.id),
        ),
      );
    },

    async addReference(image, fileName, details) {
      return withDetails(await client.postReference(sessionId, image, fileName), details);
    },

    async addVariantReference(variantId, details) {
      const parsed = parseVariantId(variantId);
      if (!parsed || !findRound(parsed.directory)) {
        return fail("not-found", `Variant ${variantId} is not in session ${sessionId}.`);
      }
      const posted = await client.postVariantReference(sessionId, Number(parsed.directory), parsed.fileId);
      return withDetails(posted, details);
    },

    async updateReference(id, edit) {
      const saved = await client.putReference(sessionId, id, {
        role: edit.role,
        note: edit.note,
        retired: edit.isRetired,
      });
      if (!saved.ok) {
        return saved;
      }
      keepReference(saved.value.reference);
      return succeed({
        data: domainReference(saved.value.reference),
        changes: [{ action: "updated", record: "reference", id }],
        warnings: [],
      });
    },

    async updateWorkspace(id, edit) {
      const { categoryOrder } = edit;
      if (categoryOrder) {
        const saved = await changeCategories((list) => {
          const ordered = categoryOrder.flatMap((id) => list.find((category) => category.id === id) ?? []);
          return succeed({
            list: [...ordered, ...list.filter((category) => !ordered.includes(category))],
            data: undefined,
          });
        });
        if (!saved.ok) {
          return saved;
        }
      }
      const workspace = await repository.getWorkspace(id);
      return workspace.ok
        ? succeed({
            data: workspace.value,
            changes: [{ action: "updated", record: "workspace", id }],
            warnings: [],
          })
        : workspace;
    },

    async listRounds() {
      const loaded = requireBrief();
      if (!loaded.ok) {
        return loaded;
      }
      const shared = domainBrief(loaded.value);
      return succeed(rounds.map((round) => toRound(sessionId, shared, round, rounds)));
    },

    async getRound(id) {
      const listed = await repository.listRounds(sessionId);
      if (!listed.ok) {
        return listed;
      }
      const round = listed.value.find((candidate) => candidate.id === id);
      return round ? succeed(round) : fail("not-found", `Round ${id} is not in session ${sessionId}.`);
    },

    async listVariants(roundId) {
      const round = findRound(roundId);
      if (!round) {
        return fail("not-found", `Round ${roundId} is not in session ${sessionId}.`);
      }
      const variants = [...round.variants]
        .sort((first, second) => first.number - second.number)
        .map((variant) =>
          toVariant(
            round.directory,
            variant,
            client.variantImageUrl(sessionId, round.directory, variant.image),
          ),
        );
      return succeed(variants);
    },

    async judgeRound(id, sent) {
      const round = findRound(id);
      if (!round) {
        return fail("not-found", `Round ${id} is not in session ${sessionId}.`);
      }
      const saved = await saves.flush();
      if (!saved.ok) {
        return fail(
          saved.error.code,
          `Your latest marks are not saved yet, so nothing was sent. ${saved.error.message}`,
          true,
        );
      }
      const judged = await client.judgeRound(sessionId, round.directory, sent);
      if (!judged.ok) {
        return judged;
      }
      Object.assign(round, judged.value);
      const updated = await repository.getRound(id);
      return updated.ok
        ? succeed({
            data: updated.value,
            changes: [{ action: "updated", record: "round", id }],
            warnings: [],
          })
        : updated;
    },

    async setFlag(variantId, flag) {
      const parsed = parseVariantId(variantId);
      const round = parsed ? findRound(parsed.directory) : undefined;
      if (!parsed || !round?.variants.some((variant) => variant.id === parsed.fileId)) {
        return fail("not-found", `Variant ${variantId} is not in session ${sessionId}.`);
      }
      return editJudgments(round, (judgments) => {
        const flags = judgments.flags ?? [];
        const others = flags.filter((entry) => entry.variant_id !== parsed.fileId);
        const hadFlag = others.length < flags.length;
        return {
          judgments: {
            ...judgments,
            flags: flag ? [...others, { variant_id: parsed.fileId, flag }] : others,
          },
          data: flag,
          mutation: {
            changes: [
              { action: flag ? (hadFlag ? "updated" : "created") : "deleted", record: "flag", id: variantId },
            ],
            warnings: [],
          },
        };
      });
    },

    async listFlags(roundId) {
      const round = findRound(roundId);
      if (!round) {
        return fail("not-found", `Round ${roundId} is not in session ${sessionId}.`);
      }
      return succeed(
        new Map<VariantId, VariantFlag>(
          (judgmentsOf(round).flags ?? []).map((entry) => [
            variantIdOf(round.directory, entry.variant_id),
            entry.flag,
          ]),
        ),
      );
    },

    async saveRegion(input) {
      const parsed = parseVariantId(input.variantId);
      const round = parsed ? findRound(parsed.directory) : undefined;
      if (!parsed || !round?.variants.some((variant) => variant.id === parsed.fileId)) {
        return fail("not-found", `Variant ${input.variantId} is not in session ${sessionId}.`);
      }
      const existing = regionOwner(input.id)?.region;
      const region: Region = {
        id: input.id,
        variantId: input.variantId,
        roundId: asId(round.directory),
        workspaceId: sessionId,
        number: existing?.number ?? Math.max(0, ...allRegions().map((entry) => entry.region.number)) + 1,
        rect: input.rect,
        elementLabel: input.elementLabel,
        createdAt: existing?.createdAt ?? now(),
      };
      return editJudgments(round, (judgments) => ({
        judgments: {
          ...judgments,
          regions: [
            ...judgments.regions.filter((r) => r.id !== region.id),
            fromRegion(region, parsed.fileId),
          ],
        },
        data: region,
        mutation: {
          changes: [{ action: existing ? "updated" : "created", record: "region", id: region.id }],
          warnings: [],
        },
      }));
    },

    async deleteRegion(id) {
      const owner = regionOwner(id);
      if (!owner) {
        return fail("not-found", `Region ${id} is not in session ${sessionId}.`);
      }
      const removedJudgments = allJudgments()
        .map((entry) => entry.judgment)
        .filter((judgment) => judgment.regionId === id);
      return editJudgments(owner.round, (judgments) => ({
        judgments: {
          ...judgments,
          regions: judgments.regions.filter((region) => region.id !== id),
          judgments: judgments.judgments.filter((judgment) => judgment.region_id !== id),
        },
        data: { region: owner.region, judgments: removedJudgments },
        mutation: { changes: [{ action: "deleted", record: "region", id }], warnings: [] },
      }));
    },

    async restoreRegion(deleted) {
      const parsed = parseVariantId(deleted.region.variantId);
      const round = parsed ? findRound(parsed.directory) : undefined;
      if (!parsed || !round) {
        return fail("not-found", `Round of region ${deleted.region.id} is no longer in the session.`);
      }
      const categoriesById = new Map(categoryList().map((category) => [category.id, category]));
      return editJudgments(round, (judgments) => ({
        judgments: {
          ...judgments,
          regions: [...judgments.regions, fromRegion(deleted.region, parsed.fileId)],
          judgments: [
            ...judgments.judgments,
            ...deleted.judgments.map((j) =>
              fromJudgment(j, j.categoryId ? categoriesById.get(j.categoryId) : undefined),
            ),
          ],
        },
        data: deleted.region,
        mutation: { changes: [{ action: "created", record: "region", id: deleted.region.id }], warnings: [] },
      }));
    },

    async listRegions(query) {
      const regions = allRegions().map((entry) => entry.region);
      const matching =
        "variantId" in query ? regions.filter((region) => region.variantId === query.variantId) : regions;
      return succeed([...matching].sort((first, second) => first.number - second.number));
    },

    async attachImage(regionId, image) {
      const owner = regionOwner(regionId);
      if (!owner) {
        return fail("not-found", `Region ${regionId} is not in session ${sessionId}.`);
      }
      const editable = ensureJudgmentsEditable(owner.round.round);
      if (!editable.ok) {
        return fail("locked", editable.error.message);
      }
      const { directory } = owner.round;
      const stored = await client.putAttachment(sessionId, directory, image);
      return stored.ok
        ? succeed(
            toAttachment(stored.value, client.attachmentImageUrl(sessionId, directory, stored.value.file)),
          )
        : stored;
    },

    async saveJudgment(input) {
      const owner = regionOwner(input.regionId);
      if (!owner) {
        return fail("not-found", `Region ${input.regionId} is not in session ${sessionId}.`);
      }
      const existing = allJudgments().find((entry) => entry.judgment.id === input.id)?.judgment;
      const attachments = uniqueAttachments(input.attachments ?? existing?.attachments ?? []);
      if (input.rating === 0 && (input.note ?? "").trim() === "" && attachments.length === 0) {
        return fail("invalid-input", "A judgment needs a rating, a note or an image; delete it to clear it.");
      }
      if (attachments.length > MAX_ATTACHMENTS_PER_JUDGMENT) {
        return fail("invalid-input", ATTACHMENT_REFUSALS.tooMany);
      }
      const timestamp = now();
      const judgment: Judgment = {
        ...input,
        attachments,
        workspaceId: sessionId,
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      };
      const category = categoryList().find((candidate) => candidate.id === input.categoryId);
      return editJudgments(owner.round, (judgments) => ({
        judgments: {
          ...judgments,
          judgments: replaceById(judgments.judgments, fromJudgment(judgment, category)),
        },
        data: judgment,
        mutation: {
          changes: [{ action: existing ? "updated" : "created", record: "judgment", id: judgment.id }],
          warnings: [],
        },
      }));
    },

    async deleteJudgment(id) {
      const entry = allJudgments().find((candidate) => candidate.judgment.id === id);
      if (!entry) {
        return fail("not-found", `Judgment ${id} is not in session ${sessionId}.`);
      }
      return editJudgments(entry.round, (judgments) => ({
        judgments: { ...judgments, judgments: judgments.judgments.filter((judgment) => judgment.id !== id) },
        data: entry.judgment,
        mutation: { changes: [{ action: "deleted", record: "judgment", id }], warnings: [] },
      }));
    },

    async listJudgments(query) {
      const judgments = allJudgments().map((entry) => entry.judgment);
      return succeed(
        "regionId" in query ? judgments.filter((j) => j.regionId === query.regionId) : judgments,
      );
    },

    async saveCategory(category) {
      if (category.name.trim() === "") {
        return fail("invalid-input", "A category needs a name.");
      }
      const saved = await changeCategories((list) => {
        const isNameInUse = list.some(
          (other) =>
            other.id !== category.id &&
            !other.isArchived &&
            other.name.trim().toLowerCase() === category.name.trim().toLowerCase(),
        );
        if (!category.isArchived && isNameInUse) {
          return fail(
            "invalid-input",
            `“${category.name.trim()}” is already a category in use. Rename or archive that one first.`,
          );
        }
        const isNew = !list.some((candidate) => candidate.id === category.id);
        return succeed({ list: replaceById(list, category), data: isNew });
      });
      if (!saved.ok) {
        return saved;
      }
      return succeed({
        data: category,
        changes: [{ action: saved.value ? "created" : "updated", record: "category", id: category.id }],
        warnings: [],
      });
    },

    async listCategories() {
      return succeed(categoryList());
    },
  };
  return repository;
}

// === PRIVATE HELPERS ===

function workspaceOf(
  sessionId: WorkspaceId,
  brief: SessionBrief,
  references: Workspace["references"],
  categoryOrder: Workspace["categoryOrder"],
): Workspace {
  return {
    id: sessionId,
    name: brief.title,
    brief: toBrief(brief, DEFAULT_MAX_VARIANTS),
    references,
    categoryOrder,
    createdAt: brief.created_at,
  };
}

/** The same image attached twice to one judgment is one image. */
function uniqueAttachments(attachments: readonly Attachment[]): Attachment[] {
  const files = new Set<string>();
  return attachments.filter(({ file }) => !files.has(file) && files.add(file));
}

function replaceById<T extends { id: string }>(items: readonly T[], item: T): T[] {
  return items.some((candidate) => candidate.id === item.id)
    ? items.map((candidate) => (candidate.id === item.id ? item : candidate))
    : [...items, item];
}
