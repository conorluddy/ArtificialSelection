import { describe, expect, test } from "vitest";
import { createStaticSessionClient } from "./staticSessionClient";
import { readDemoSession } from "./testing";

function clientOver(answer: () => Response | Promise<Response>) {
  const requested: string[] = [];
  const client = createStaticSessionClient("/artificialselection/", async (input) => {
    requested.push(String(input));
    return answer();
  });
  return { client, requested };
}

const bundled = () => new Response(JSON.stringify([readDemoSession()]));

describe("the session client of a page with no server", () => {
  test("reads every session from one bundled file, fetched once", async () => {
    const { client, requested } = clientOver(bundled);
    const listed = await client.listSessions();
    expect(listed).toMatchObject({ ok: true, value: [{ session: "demo", latest_round: "02" }] });
    expect(await client.fetchRound("demo", "02")).toMatchObject({
      ok: true,
      value: { round: { status: "ready" } },
    });
    expect(requested).toEqual(["/artificialselection/demo/sessions.json"]);
  });

  test("images are plain files under the page's base address", () => {
    const { client } = clientOver(bundled);
    expect(client.variantImageUrl("demo", "02", "variants/v01.png")).toBe(
      "/artificialselection/demo/demo/rounds/02/variants/v01.png",
    );
    expect(client.referenceImageUrl("demo", "palette-swatch.png")).toBe(
      "/artificialselection/demo/demo/references/palette-swatch.png",
    );
  });

  test("a visitor can judge and send a round, and it holds for the life of the tab only", async () => {
    const { client } = clientOver(bundled);
    const before = Date.now();
    const sent = await client.judgeRound("demo", "02", { personNote: "Closer.", direction: "polish" });
    expect(sent).toMatchObject({
      ok: true,
      value: { round: { status: "judged", person_note: "Closer.", next_direction: "polish" } },
    });
    const judgedAt =
      sent.ok && sent.value.round.status === "judged" ? Date.parse(sent.value.round.judged_at) : 0;
    expect(judgedAt).toBeGreaterThanOrEqual(before);
    expect(await client.judgeRound("demo", "02", { personNote: null, direction: null })).toMatchObject({
      ok: false,
      error: { code: "locked" },
    });
    const fresh = clientOver(bundled).client;
    expect(await fresh.fetchRound("demo", "02")).toMatchObject({
      ok: true,
      value: { round: { status: "ready" } },
    });
  });

  test("a bundle that cannot be loaded is a retryable error, and the next call tries again", async () => {
    let attempts = 0;
    const { client } = clientOver(() => {
      attempts += 1;
      return attempts === 1 ? new Response("gone", { status: 404 }) : bundled();
    });
    expect(await client.listSessions()).toMatchObject({
      ok: false,
      error: { code: "server-unavailable", retryable: true },
    });
    expect((await client.listSessions()).ok).toBe(true);
  });
});
