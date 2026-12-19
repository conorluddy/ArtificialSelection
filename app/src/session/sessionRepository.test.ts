import { describe, expect, test } from "vitest";
import { asId, type JudgmentId, type RegionId, type RoundId, type VariantId } from "../domain/ids";
import { DEMO_SESSION_ID, openDemoServices, unwrap } from "./testing";

const regionId = asId<RegionId>("m-03");
const rect = { xPx: 10, yPx: 10, widthPx: 100, heightPx: 50 };

describe("session repository", () => {
  test("rounds map from the session folder with status, summary and the judgments they respond to", async () => {
    const { services } = await openDemoServices();
    const rounds = unwrap(await services.repository.listRounds(DEMO_SESSION_ID));
    expect(rounds.map((round) => [round.id, round.status])).toEqual([
      ["01", "judged"],
      ["02", "ready"],
    ]);
    expect(rounds[0]?.personNote).toBe("Split is closest; the headline needs more weight.");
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
    const judged = unwrap(await repository.judgeRound(asId<RoundId>("02"), "Closer"));
    expect(judged.data).toMatchObject({ status: "judged", personNote: "Closer" });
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
    const judged = await services.repository.judgeRound(asId<RoundId>("02"), null);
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
