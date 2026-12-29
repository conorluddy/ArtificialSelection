import { describe, expect, test } from "vitest";
import {
  asId,
  type CategoryId,
  type JudgmentId,
  type RegionId,
  type RoundId,
  type VariantId,
} from "../domain/ids";
import { DEMO_SESSION_ID, memoryStorage, openDemoServices, pngFile, unwrap } from "./testing";

const regionId = asId<RegionId>("m-03");
const rect = { xPx: 10, yPx: 10, widthPx: 100, heightPx: 50 };
const pngBlob = pngFile;

describe("session repository", () => {
  test("rounds map from the session folder with status, summary and the judgments they respond to", async () => {
    const { services } = await openDemoServices();
    const rounds = unwrap(await services.repository.listRounds(DEMO_SESSION_ID));
    expect(rounds.map((round) => [round.id, round.status])).toEqual([
      ["01", "judged"],
      ["02", "ready"],
    ]);
    expect(rounds[0]?.personNote).toBe("Split is closest; the headline needs more weight.");
    // Round 1 was judged before directions existed: it has none.
    expect(rounds[0]?.nextDirection).toBeNull();
    expect(rounds[1]?.parent).toEqual({ kind: "round", roundId: "01" });
    expect(rounds[1]?.inputs.selectedJudgments.map((judgment) => judgment.judgmentId)).toEqual([
      "j-01",
      "j-02",
    ]);
  });

  test("variant IDs carry their round, so v01 in two rounds stays distinct", async () => {
    const { services } = await openDemoServices();
    const variants = unwrap(await services.repository.listVariants(asId<RoundId>("02")));
    expect(variants.map((variant) => variant.id)).toEqual(["02-v01", "02-v02"]);
    expect(variants[0]?.artwork.imageUrl).toContain("/rounds/02/variants/v01.png");
  });

  test("a region and judgment on a ready round are saved to the server as snake_case judgments", async () => {
    const { services, client } = await openDemoServices();
    const { repository } = services;
    unwrap(
      await repository.saveRegion({
        id: regionId,
        variantId: asId<VariantId>("02-v01"),
        rect,
        elementLabel: null,
      }),
    );
    unwrap(
      await repository.saveJudgment({
        id: asId<JudgmentId>("j-03"),
        regionId,
        categoryId: null,
        rating: 5,
        note: "Yes",
      }),
    );
    unwrap(await repository.saves.flush());
    const saved = client.putLog.at(-1)?.judgments;
    expect(saved?.regions).toEqual([
      expect.objectContaining({
        id: "m-03",
        variant_id: "v01",
        number: 3,
        rect: { x_px: 10, y_px: 10, width_px: 100, height_px: 50 },
      }),
    ]);
    expect(saved?.judgments).toEqual([
      expect.objectContaining({ id: "j-03", region_id: "m-03", rating: 5, note: "Yes" }),
    ]);
  });

  test("an image attached to a judgment is stored, cited in the saved judgments and read back", async () => {
    const { services, client } = await openDemoServices();
    const { repository } = services;
    unwrap(
      await repository.saveRegion({
        id: regionId,
        variantId: asId<VariantId>("02-v01"),
        rect,
        elementLabel: null,
      }),
    );
    const image = unwrap(await repository.attachImage(regionId, pngBlob()));
    expect(image).toMatchObject({ widthPx: 40, heightPx: 20 });
    expect(image.imageUrl).toMatch(/^blob:/);
    // A judgment with an image and nothing else is kept.
    const judgmentId = asId<JudgmentId>("j-03");
    unwrap(
      await repository.saveJudgment({
        id: judgmentId,
        regionId,
        categoryId: null,
        rating: 0,
        note: null,
        attachments: [image, image],
      }),
    );
    unwrap(await repository.saves.flush());
    expect(client.putLog.at(-1)?.judgments.judgments).toEqual([
      expect.objectContaining({
        id: "j-03",
        rating: 0,
        note: null,
        attachments: [{ file: image.file, width_px: 40, height_px: 20 }],
      }),
    ]);
    // An edit that does not mention images keeps them.
    unwrap(
      await repository.saveJudgment({ id: judgmentId, regionId, categoryId: null, rating: 4, note: null }),
    );
    expect(unwrap(await repository.listJudgments({ regionId }))).toEqual([
      expect.objectContaining({ id: "j-03", rating: 4, attachments: [image] }),
    ]);
  });

  test("a judgment without images is written without the field, and one with nothing at all is refused", async () => {
    const { services, client } = await openDemoServices();
    const { repository } = services;
    unwrap(
      await repository.saveRegion({
        id: regionId,
        variantId: asId<VariantId>("02-v01"),
        rect,
        elementLabel: null,
      }),
    );
    const empty = {
      id: asId<JudgmentId>("j-03"),
      regionId,
      categoryId: null,
      rating: 0,
      note: null,
    } as const;
    expect(await repository.saveJudgment({ ...empty, attachments: [] })).toMatchObject({
      ok: false,
      error: { code: "invalid-input" },
    });
    unwrap(await repository.saveJudgment({ ...empty, note: "Yes" }));
    unwrap(await repository.saves.flush());
    expect(client.putLog.at(-1)?.judgments.judgments[0]).not.toHaveProperty("attachments");
  });

  test("a judgment takes at most four images, and a judged round takes none", async () => {
    const { services } = await openDemoServices();
    const { repository } = services;
    unwrap(
      await repository.saveRegion({
        id: regionId,
        variantId: asId<VariantId>("02-v01"),
        rect,
        elementLabel: null,
      }),
    );
    const images = [];
    for (const shade of [10, 20, 30, 40, 50]) {
      images.push(unwrap(await repository.attachImage(regionId, pngBlob([shade, 0, 0]))));
    }
    const judgment = {
      id: asId<JudgmentId>("j-03"),
      regionId,
      categoryId: null,
      rating: 0,
      note: null,
    } as const;
    expect(await repository.saveJudgment({ ...judgment, attachments: images })).toMatchObject({
      ok: false,
      error: { code: "invalid-input" },
    });
    unwrap(await repository.saveJudgment({ ...judgment, attachments: images.slice(0, 4) }));
    expect(await repository.attachImage(asId<RegionId>("m-01"), pngBlob())).toMatchObject({
      ok: false,
      error: { code: "locked" },
    });
  });

  test("a removed region comes back with the images on its judgments", async () => {
    const { services } = await openDemoServices();
    const { repository } = services;
    unwrap(
      await repository.saveRegion({
        id: regionId,
        variantId: asId<VariantId>("02-v01"),
        rect,
        elementLabel: null,
      }),
    );
    const image = unwrap(await repository.attachImage(regionId, pngBlob()));
    unwrap(
      await repository.saveJudgment({
        id: asId<JudgmentId>("j-03"),
        regionId,
        categoryId: null,
        rating: 0,
        note: null,
        attachments: [image],
      }),
    );
    const deleted = unwrap(await repository.deleteRegion(regionId));
    unwrap(await repository.restoreRegion(deleted.data));
    expect(unwrap(await repository.listJudgments({ regionId }))[0]?.attachments).toEqual([image]);
  });

  test("a flag is set, replaced and cleared on a ready round without touching a region or a judgment", async () => {
    const { services, client } = await openDemoServices();
    const { repository } = services;
    const roundTwo = asId<RoundId>("02");
    const first = asId<VariantId>("02-v01");
    const second = asId<VariantId>("02-v02");
    expect(unwrap(await repository.listFlags(roundTwo)).size).toBe(0);

    expect(unwrap(await repository.setFlag(first, "pick")).changes).toEqual([
      { action: "created", record: "flag", id: first },
    ]);
    unwrap(await repository.setFlag(second, "reject"));
    // A pick on a rejected variant replaces the reject: one flag per variant.
    expect(unwrap(await repository.setFlag(second, "pick")).changes).toEqual([
      { action: "updated", record: "flag", id: second },
    ]);
    expect([...unwrap(await repository.listFlags(roundTwo))]).toEqual([
      [first, "pick"],
      [second, "pick"],
    ]);
    expect(unwrap(await repository.setFlag(first, null)).changes).toEqual([
      { action: "deleted", record: "flag", id: first },
    ]);

    unwrap(await repository.saves.flush());
    expect(client.putLog.at(-1)?.judgments).toMatchObject({
      flags: [{ variant_id: "v02", flag: "pick" }],
      regions: [],
      judgments: [],
    });
  });

  test("a judged round shows no change of flag, and an unknown variant is not found", async () => {
    const { services } = await openDemoServices();
    const locked = await services.repository.setFlag(asId<VariantId>("01-v01"), "reject");
    expect(locked.ok ? null : locked.error.code).toBe("locked");
    const missing = await services.repository.setFlag(asId<VariantId>("02-v09"), "pick");
    expect(missing.ok ? null : missing.error.code).toBe("not-found");
  });

  test("sending is refused while a flag is not saved, and the flag is sent once the save goes through", async () => {
    const { services, client } = await openDemoServices();
    const { repository } = services;
    client.failWritesWith = "Disk full";
    unwrap(await repository.setFlag(asId<VariantId>("02-v01"), "reject"));
    const refused = await repository.judgeRound(asId<RoundId>("02"), { personNote: null, direction: null });
    expect(refused.ok).toBe(false);
    client.failWritesWith = null;
    unwrap(await repository.judgeRound(asId<RoundId>("02"), { personNote: null, direction: null }));
    expect(client.sessions.get(DEMO_SESSION_ID)?.rounds[1]?.judgments).toMatchObject({
      locked: true,
      flags: [{ variant_id: "v01", flag: "reject" }],
    });
  });

  test("a judged round refuses new marks", async () => {
    const { services } = await openDemoServices();
    const result = await services.repository.saveRegion({
      id: regionId,
      variantId: asId<VariantId>("01-v01"),
      rect,
      elementLabel: null,
    });
    expect(result.ok ? null : result.error.code).toBe("locked");
  });

  test("sending a round saves pending marks first, then locks it with the note", async () => {
    const { services, client } = await openDemoServices();
    const { repository } = services;
    unwrap(
      await repository.saveRegion({
        id: regionId,
        variantId: asId<VariantId>("02-v02"),
        rect,
        elementLabel: null,
      }),
    );
    const judged = unwrap(
      await repository.judgeRound(asId<RoundId>("02"), { personNote: "Closer", direction: "explore" }),
    );
    expect(judged.data).toMatchObject({ status: "judged", personNote: "Closer", nextDirection: "explore" });
    const stored = client.sessions.get(DEMO_SESSION_ID)?.rounds[1]?.judgments;
    expect(stored).toMatchObject({ locked: true, regions: [expect.objectContaining({ id: "m-03" })] });
  });

  test("a failed save is reported and the round is not sent", async () => {
    const { services, client } = await openDemoServices();
    client.failWritesWith = "Disk full";
    unwrap(
      await services.repository.saveRegion({
        id: regionId,
        variantId: asId<VariantId>("02-v02"),
        rect,
        elementLabel: null,
      }),
    );
    const judged = await services.repository.judgeRound(asId<RoundId>("02"), {
      personNote: null,
      direction: null,
    });
    expect(judged.ok).toBe(false);
    expect(services.repository.saves.current()).toMatchObject({
      status: "failed",
      error: { message: "Disk full" },
    });
  });

  test("a refresh picks up a round the agent added and keeps unsaved local marks", async () => {
    const { services, client } = await openDemoServices();
    client.failWritesWith = "Offline";
    unwrap(
      await services.repository.saveRegion({
        id: regionId,
        variantId: asId<VariantId>("02-v02"),
        rect,
        elementLabel: null,
      }),
    );
    await services.repository.saves.flush();
    const session = client.sessions.get(DEMO_SESSION_ID);
    session?.rounds.push({
      round: {
        schema_version: "1.0.0",
        number: 3,
        status: "rendering",
        max_variants: 6,
        variant_count: 0,
        summary: null,
        created_at: "2026-12-01T11:00:00.000Z",
      },
      variants: [],
      judgments: null,
    });
    unwrap(await services.repository.refresh());
    expect(unwrap(await services.repository.listRounds(DEMO_SESSION_ID)).map((round) => round.id)).toEqual([
      "01",
      "02",
      "03",
    ]);
    expect(
      unwrap(await services.repository.listRegions({ variantId: asId<VariantId>("02-v02") })),
    ).toHaveLength(1);
  });
});

describe("the session's categories", () => {
  const DEFAULT_IDS = ["typography", "colour", "layout", "imagery", "hierarchy", "tone"];
  const folderList = {
    schema_version: "1.1.0",
    categories: [
      { id: "tone", name: "Tone", guidance: "Quiet.", archived: false },
      { id: "old", name: "Old", guidance: "", archived: true },
      { id: "typography", name: "Typography", guidance: "Serif only.", archived: false },
    ],
  };
  const newCategory = {
    id: asId<CategoryId>("pop"),
    workspaceId: DEMO_SESSION_ID,
    name: "Make it pop",
    guidance: "One focal point.",
    isArchived: false,
  };
  const listed = async (repository: Awaited<ReturnType<typeof openDemoServices>>["services"]["repository"]) =>
    unwrap(await repository.listCategories(DEMO_SESSION_ID));
  const storedIn = (client: Awaited<ReturnType<typeof openDemoServices>>["client"]) =>
    client.sessions.get(DEMO_SESSION_ID)?.session.categories ?? null;

  /** What a page before contract 1.1.0 left in local storage for this session. */
  function legacyStorage() {
    const storage = memoryStorage();
    const category = (id: string, name: string) => ({
      id,
      workspaceId: DEMO_SESSION_ID,
      name,
      guidance: `About ${name}.`,
      isArchived: false,
    });
    storage.setItem(
      `artificialselection:categories:${DEMO_SESSION_ID}`,
      JSON.stringify({
        categories: [category("typography", "Typography"), category("mine", "Mine")],
        order: ["mine", "typography"],
      }),
    );
    return storage;
  }

  test("a folder with no category file shows the default list and writes nothing", async () => {
    const { services, client } = await openDemoServices();
    expect((await listed(services.repository)).map((category) => category.id)).toEqual(DEFAULT_IDS);
    expect(unwrap(await services.repository.getWorkspace(DEMO_SESSION_ID)).categoryOrder).toEqual(
      DEFAULT_IDS,
    );
    expect(storedIn(client)).toBeNull();
  });

  test("the list comes from the folder, in its order, archived ones included", async () => {
    const { services } = await openDemoServices((session) => {
      session.session.categories = folderList;
    });
    expect(
      (await listed(services.repository)).map(({ id, guidance, isArchived }) => [id, guidance, isArchived]),
    ).toEqual([
      ["tone", "Quiet.", false],
      ["old", "", true],
      ["typography", "Serif only.", false],
    ]);
  });

  test("a new category and a reorder are each written to the folder as the whole list", async () => {
    const { services, client } = await openDemoServices();
    unwrap(await services.repository.saveCategory(newCategory));
    expect(storedIn(client)?.categories.map((category) => category.id)).toEqual([...DEFAULT_IDS, "pop"]);
    expect(storedIn(client)?.schema_version).toBe("1.5.0");
    const order = ["pop", ...DEFAULT_IDS].map((id) => asId<CategoryId>(id));
    unwrap(await services.repository.updateWorkspace(DEMO_SESSION_ID, { categoryOrder: order }));
    expect(storedIn(client)?.categories.map((category) => category.id)).toEqual(order);
    expect((await listed(services.repository)).map((category) => category.id)).toEqual(order);
  });

  test("two changes made at once both land: the second is applied to what the first left", async () => {
    const { services, client } = await openDemoServices();
    const tone = (await listed(services.repository)).find((category) => category.id === "tone");
    const order = ["tone", ...DEFAULT_IDS.filter((id) => id !== "tone")].map((id) => asId<CategoryId>(id));
    const [reworded, reordered] = await Promise.all([
      services.repository.saveCategory({ ...(tone ?? newCategory), guidance: "Colder." }),
      services.repository.updateWorkspace(DEMO_SESSION_ID, { categoryOrder: order }),
    ]);
    expect([reworded.ok, reordered.ok]).toEqual([true, true]);
    expect(storedIn(client)?.categories[0]).toMatchObject({ id: "tone", guidance: "Colder." });
  });

  test("a list an older page kept in this browser is shown, then written on the first change", async () => {
    const { services, client } = await openDemoServices(undefined, legacyStorage());
    expect((await listed(services.repository)).map((category) => category.id)).toEqual([
      "mine",
      "typography",
    ]);
    expect(storedIn(client)).toBeNull();
    unwrap(await services.repository.saveCategory(newCategory));
    expect(storedIn(client)?.categories).toEqual([
      { id: "mine", name: "Mine", guidance: "About Mine.", archived: false },
      { id: "typography", name: "Typography", guidance: "About Typography.", archived: false },
      { id: "pop", name: "Make it pop", guidance: "One focal point.", archived: false },
    ]);
  });

  test("the folder's list wins over one kept in this browser", async () => {
    const { services } = await openDemoServices((session) => {
      session.session.categories = folderList;
    }, legacyStorage());
    expect((await listed(services.repository)).map((category) => category.id)).toEqual([
      "tone",
      "old",
      "typography",
    ]);
  });

  test("a refused write is reported and the list stays as it was", async () => {
    const { services, client } = await openDemoServices();
    client.failWritesWith = "Disk full";
    const saved = await services.repository.saveCategory(newCategory);
    expect(saved.ok ? null : saved.error.message).toBe("Disk full");
    const reordered = await services.repository.updateWorkspace(DEMO_SESSION_ID, {
      categoryOrder: [...DEFAULT_IDS].reverse().map((id) => asId<CategoryId>(id)),
    });
    expect(reordered.ok).toBe(false);
    expect((await listed(services.repository)).map((category) => category.id)).toEqual(DEFAULT_IDS);
    expect(storedIn(client)).toBeNull();
  });

  test("a category may not take the name of another one in use", async () => {
    const { services, client } = await openDemoServices();
    const refused = await services.repository.saveCategory({ ...newCategory, name: " colour " });
    expect(refused.ok ? null : refused.error.code).toBe("invalid-input");
    expect(storedIn(client)).toBeNull();
  });

  test("editing a category leaves the snapshots on a judged round alone", async () => {
    const { services, client } = await openDemoServices();
    const judgedBefore = structuredClone(client.sessions.get(DEMO_SESSION_ID)?.rounds[0]?.judgments);
    const snapshotBefore = unwrap(await services.repository.listRounds(DEMO_SESSION_ID))[1]?.inputs
      .selectedJudgments[0]?.category;
    expect(snapshotBefore?.name).toBe("Typography");
    const typography = (await listed(services.repository)).find((category) => category.name === "Typography");
    unwrap(
      await services.repository.saveCategory({
        ...(typography ?? newCategory),
        name: "Type",
        guidance: "Reworded after the round was sent.",
      }),
    );
    unwrap(await services.repository.saves.flush());
    unwrap(await services.repository.refresh());
    expect(client.putLog).toEqual([]);
    expect(client.sessions.get(DEMO_SESSION_ID)?.rounds[0]?.judgments).toEqual(judgedBefore);
    expect(
      unwrap(await services.repository.listRounds(DEMO_SESSION_ID))[1]?.inputs.selectedJudgments[0]?.category,
    ).toEqual(snapshotBefore);
  });

  test("a refresh picks up a list written from another browser", async () => {
    const { services, client } = await openDemoServices();
    const session = client.sessions.get(DEMO_SESSION_ID);
    if (session) {
      session.session.categories = folderList;
    }
    unwrap(await services.repository.refresh());
    expect((await listed(services.repository))[0]).toMatchObject({ id: "tone", guidance: "Quiet." });
  });
});
