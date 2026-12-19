import { DEFAULT_MAX_VARIANTS } from "@session/contract";
import type { JudgmentsRecord, ReferenceEntry, SessionBrief } from "@session/records";
import { emptyJudgments, ensureJudgmentsEditable } from "@session/roundStatus";
import type { SessionIssue } from "@session/session.types";
import { asId, type WorkspaceId } from "../domain/ids";
import { fail, type Result, succeed } from "../domain/result";
import type { Judgment, Region, Workspace } from "../domain/studio.types";
import { type CategoryStore, withCategoriesFromJudgments } from "./categoryStore";
import { createJudgmentSaves, type JudgmentSaves } from "./judgmentSaves";
import type { Mutation, StudioRepository } from "./repository.types";
import type { SessionClient } from "./sessionClient";
import {
  fromJudgment,
  fromRegion,
  type LoadedRoundDocument,
  parseVariantId,
  toBrief,
  toJudgment,
  toReference,
  toRegion,
  toRound,
  toVariant,
} from "./sessionMapping";

// One open session: the server's documents held in memory, read through the StudioRepository contract.
// `refresh` reloads from the server (on open and on every change event); edits to a ready round's judgments apply
// here at once and are saved by JudgmentSaves.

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
  categories: CategoryStore;
  now?: () => string;
  saveDelayMs?: number;
}

// === PUBLIC API ===

export function createSessionRepository(options: SessionRepositoryOptions): SessionRepository {
  const { sessionId, client, categories } = options;
  const now = options.now ?? (() => new Date().toISOString());
  let brief: SessionBrief | null = null;
  let referenceEntries: readonly ReferenceEntry[] = [];
  let rounds: LoadedRoundDocument[] = [];
  let issues: readonly SessionIssue[] = [];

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
    const known = categoryList().categories;
    const categoryIdOf = (snapshot: { id: string; name: string }) =>
      (
        known.find((category) => category.id === snapshot.id) ??
        known.find((category) => category.name.toLowerCase() === snapshot.name.toLowerCase())
      )?.id ?? null;
    return rounds.flatMap((round) =>
      judgmentsOf(round).judgments.map((judgment) => ({
        round,
        judgment: {
          ...toJudgment(sessionId, judgment),
          categoryId: judgment.category ? categoryIdOf(judgment.category) : null,
        },
      })),
    );
  };
  const categoryList = () =>
    withCategoriesFromJudgments(
      categories.read(),
      sessionId,
      rounds.flatMap((round) => judgmentsOf(round).judgments.flatMap((judgment) => judgment.category ?? [])),
    );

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

  const regionOwner = (regionId: string) => allRegions().find((entry) => entry.region.id === regionId);

  const repository: SessionRepository = {
    sessionId,
    saves,
    issues: () => issues,

    async refresh() {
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
          referenceEntries.map((entry) =>
            toReference(entry, client.referenceImageUrl(sessionId, entry.file)),
          ),
          categoryList().order,
        ),
      );
    },

    async updateWorkspace(id, edit) {
      if (edit.categoryOrder) {
        categories.write({ ...categoryList(), order: edit.categoryOrder });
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

    async judgeRound(id, personNote) {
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
      const judged = await client.judgeRound(sessionId, round.directory, personNote);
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
      const categoriesById = new Map(categoryList().categories.map((category) => [category.id, category]));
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

    async saveJudgment(input) {
      if (input.rating === 0 && (input.note ?? "").trim() === "") {
        return fail("invalid-input", "A judgment needs a rating, a note or both; delete it to clear it.");
      }
      const owner = regionOwner(input.regionId);
      if (!owner) {
        return fail("not-found", `Region ${input.regionId} is not in session ${sessionId}.`);
      }
      const existing = allJudgments().find((entry) => entry.judgment.id === input.id)?.judgment;
      const timestamp = now();
      const judgment: Judgment = {
        ...input,
        workspaceId: sessionId,
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      };
      const category = categoryList().categories.find((candidate) => candidate.id === input.categoryId);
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
      const list = categoryList();
      const isNew = !list.categories.some((candidate) => candidate.id === category.id);
      categories.write({
        categories: isNew ? [...list.categories, category] : replaceById(list.categories, category),
        order: isNew ? [...list.order, category.id] : list.order,
      });
      return succeed({
        data: category,
        changes: [{ action: isNew ? "created" : "updated", record: "category", id: category.id }],
        warnings: [],
      });
    },

    async listCategories() {
      const list = categoryList();
      const byId = new Map(list.categories.map((category) => [category.id, category]));
      const ordered = list.order.flatMap((id) => byId.get(id) ?? []);
      const unordered = list.categories.filter((category) => !list.order.includes(category.id));
      return succeed([...ordered, ...unordered]);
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

function replaceById<T extends { id: string }>(items: readonly T[], item: T): T[] {
  return items.some((candidate) => candidate.id === item.id)
    ? items.map((candidate) => (candidate.id === item.id ? item : candidate))
    : [...items, item];
}
