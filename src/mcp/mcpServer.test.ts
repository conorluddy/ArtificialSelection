import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { WRITE_HEADER } from "../product.js";
import { createTemporaryRoot, rootWithDemoSession, solidPng } from "../session/testing.js";
import { connectAgent, type ScriptedAgent } from "./testing.js";

const BRIEF = {
  title: "Winter poster",
  direction: "Quiet, technical, confident.",
  required_copy: ["Build context, not prompts."],
  canvas: { width_px: 64, height_px: 40 },
  max_variants: 4,
};

// Renderers the agent might reach for. None may be named in anything the agent reads: it is told method, not tools.
const DEFAULT_CATEGORY_IDS = ["typography", "colour", "layout", "imagery", "hierarchy", "tone"];
/** What the agent sees after the person's edit: in their order, without the archived one. */
const EDITED_CATEGORIES = [
  { id: "tone", name: "Tone", guidance: "Quieter than the last round." },
  { id: "typography", name: "Typography", guidance: "Serif only." },
];
const RENDERER_NAMES =
  /\b(svg|satori|typst|canvaskit|skia|playwright|puppeteer|chromium|plutobook|resvg|rsvg|inkscape|sharp|jimp|imagemagick|magick|libvips|vips|g'?mic|rough\.?js|p5|fontsource|opentype|harfbuzz|fonttools|cairo|pillow|ffmpeg|blender|figma|photoshop)\b/i;

const root = createTemporaryRoot();
let agent: ScriptedAgent;

beforeAll(async () => {
  agent = await connectAgent({ root });
}, 30_000);
afterAll(() => agent.close());

function render(path: string, shade: number): string {
  writeFileSync(path, solidPng(64, 40, [shade, 80, 40]));
  return path;
}

describe("what the agent is told", () => {
  test("the server introduces itself and gives the loop in its instructions", () => {
    expect(agent.client.getServerVersion()).toMatchObject({ name: "artificialselection" });
    const instructions = agent.client.getInstructions() ?? "";
    for (const tool of ["open_session", "start_round", "add_variant", "ready_round", "get_feedback"]) {
      expect(instructions).toContain(tool);
    }
    expect(instructions.length).toBeLessThan(2500);
  });

  test("there are seven tools, each saying what it is for and when to call it", async () => {
    const { tools } = await agent.client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "add_reference",
      "add_variant",
      "get_feedback",
      "list_sessions",
      "open_session",
      "ready_round",
      "start_round",
    ]);
    for (const tool of tools) {
      expect(tool.description?.length).toBeGreaterThan(80);
    }
    const addVariant = tools.find((tool) => tool.name === "add_variant");
    expect(addVariant?.inputSchema.required).toEqual(
      expect.arrayContaining(["image_path", "tool", "session"]),
    );
  });

  test("only the tools that write nothing say they are read-only", async () => {
    const { tools } = await agent.client.listTools();
    const readOnly = tools.filter((tool) => tool.annotations?.readOnlyHint === true).map((tool) => tool.name);
    expect(readOnly).toEqual(["list_sessions"]);
    // get_feedback writes crops: additive, and the same again when repeated.
    expect(tools.find((tool) => tool.name === "get_feedback")?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    });
  });

  test("nothing the agent reads before rendering names a rendering tool", async () => {
    const { tools } = await agent.client.listTools();
    expect(agent.client.getInstructions()).not.toMatch(RENDERER_NAMES);
    for (const tool of tools) {
      expect(`${tool.description} ${JSON.stringify(tool.inputSchema)}`, tool.name).not.toMatch(
        RENDERER_NAMES,
      );
    }
  });
});

describe("a session over MCP", () => {
  let reviewUrl = "";
  let variantsPath = "";

  test("open_session creates the session and returns the review URL; repeating it changes nothing", async () => {
    const opened = await agent.call<{
      created: boolean;
      url: string;
      path: string;
      rounds: number;
      categories: { id: string; guidance: string }[];
    }>("open_session", {
      session: "poster",
      brief: BRIEF,
    });
    expect(opened.data.categories.map((category) => category.id)).toEqual(DEFAULT_CATEGORY_IDS);
    expect(opened.data.categories[0]?.guidance).toMatch(/typeface/);
    expect(opened).toMatchObject({
      isError: false,
      data: { created: true, path: join(root, "selection/poster"), rounds: 0 },
    });
    expect(opened.guidance).toContain("start_round");
    reviewUrl = opened.data.url;
    expect(reviewUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/\?session=poster$/);
    expect((await agent.call("open_session", { session: "poster", brief: BRIEF })).data).toMatchObject({
      created: false,
    });
    expect((await agent.call("open_session", { session: "poster" })).data).toMatchObject({
      created: false,
      brief: { title: "Winter poster" },
    });
  });

  test("the URL it returned serves the session to a browser", async () => {
    const origin = new URL(reviewUrl).origin;
    const described = await (await fetch(`${origin}/__selection/sessions/poster`)).json();
    expect(described).toMatchObject({ brief: { title: "Winter poster" }, issues: [] });
  });

  test("a different brief for the same name is an error in the agreed shape, saying what to do", async () => {
    const refused = await agent.call<{ code: string; message: string; retryable: boolean }>("open_session", {
      session: "poster",
      brief: { ...BRIEF, direction: "Loud." },
    });
    expect(refused.isError).toBe(true);
    expect(Object.keys(refused.data).sort()).toEqual(["code", "message", "retryable"]);
    expect(refused.data).toMatchObject({ code: "STUDIO_BRIEF_CONFLICT", retryable: false });
    expect(refused.data.message).toContain("new session name");
  });

  test("add_reference copies the file and keeps the person's words", async () => {
    const logo = join(root, "logo.png");
    writeFileSync(logo, solidPng(8, 8, [0, 0, 0]));
    const added = await agent.call("add_reference", {
      session: "poster",
      file: logo,
      role: "fixed",
      note: "Never redraw this.",
    });
    expect(added.data).toMatchObject({
      created: true,
      reference: { id: "logo", role: "fixed", note: "Never redraw this." },
    });
    expect((await agent.call("open_session", { session: "poster" })).data).toMatchObject({
      references: [{ id: "logo", path: join(root, "selection/poster/references/logo.png") }],
    });
  });

  test("start_round returns where to write images, with round-size guidance for a first round", async () => {
    const started = await agent.call<{
      round: number;
      variants_path: string;
      categories: { id: string }[];
    }>("start_round", {
      session: "poster",
    });
    expect(started.data.categories.map((category) => category.id)).toEqual(DEFAULT_CATEGORY_IDS);
    expect(started.data).toMatchObject({
      round: 1,
      max_variants: 4,
      canvas: { width_px: 64, height_px: 40 },
    });
    expect(started.guidance).toMatch(/go wide/);
    expect(started.guidance).toMatch(/full size/);
    expect(started.guidance).toMatch(/font file/);
    expect(started.guidance).toMatch(/Measure text/);
    expect(started.guidance).toMatch(/Keep the source/);
    expect(started.guidance).toMatch(/account for/);
    expect(started.guidance).not.toMatch(/saved source/);
    expect(started.guidance).not.toMatch(RENDERER_NAMES);
    variantsPath = started.data.variants_path;
    expect((await agent.call<{ code: string }>("start_round", { session: "poster" })).data.code).toBe(
      "STUDIO_ROUND_OPEN",
    );
  });

  test("add_variant writes the record; a malformed or wrong-sized variant is rejected at the call", async () => {
    const added = await agent.call("add_variant", {
      session: "poster",
      image_path: render(join(variantsPath, "v01.png"), 100),
      tool: "svg",
      settings: { layout: "split" },
    });
    expect(added.data).toMatchObject({
      variant: { id: "v01", number: 1, responds_to: [] },
      variant_count: 1,
    });
    expect(JSON.parse(readFileSync(join(variantsPath, "v01.json"), "utf8"))).toMatchObject({
      tool: "svg",
      settings: { layout: "split" },
    });

    const big = join(root, "big.png");
    writeFileSync(big, solidPng(128, 80, [0, 0, 0]));
    expect(
      (await agent.call<{ code: string }>("add_variant", { session: "poster", image_path: big, tool: "svg" }))
        .data.code,
    ).toBe("STUDIO_VARIANT_IMAGE_SIZE");
    // An input the schema refuses never reaches the session: the SDK answers with a protocol-level error.
    const malformed = agent.client.callTool({
      name: "add_variant",
      arguments: { session: "poster", image_path: big },
    });
    await expect(malformed.then((result) => result.isError === true)).resolves.toBe(true);
    expect(readFileSync(join(variantsPath, "v01.json"), "utf8")).toContain('"v01"');
  });

  test("ready_round hands over with the URL, and get_feedback is pending until the person sends", async () => {
    const ready = await agent.call("ready_round", { session: "poster", summary: "One layout to start." });
    expect(ready.data).toMatchObject({ round: 1, status: "ready", variant_count: 1, url: reviewUrl });
    expect(ready.guidance).toContain("Send to agent");

    const startedAtMs = Date.now();
    const pending = await agent.call("get_feedback", { session: "poster", wait_seconds: 1 });
    expect(pending).toMatchObject({ isError: false, data: { status: "pending", round: 1 } });
    expect(pending.guidance).toContain("not an error");
    expect(Date.now() - startedAtMs).toBeGreaterThanOrEqual(900);
  });

  test("get_feedback returns the judgments with the rules for acting on them once the person sends", async () => {
    const base = `${new URL(reviewUrl).origin}/__selection/sessions/poster/rounds/01`;
    const headers = { [WRITE_HEADER]: "1", "content-type": "application/json" };
    const at = "2026-12-02T10:00:00.000Z";
    const judgments = {
      schema_version: "1.0.0",
      round: 1,
      locked: false,
      regions: [
        {
          id: "m1",
          variant_id: "v01",
          number: 1,
          rect: { x_px: 2, y_px: 2, width_px: 20, height_px: 10 },
          element_label: null,
          created_at: at,
        },
      ],
      judgments: [
        {
          id: "j1",
          region_id: "m1",
          rating: 4,
          note: "Keep this.",
          category: null,
          created_at: at,
          updated_at: at,
        },
      ],
    };
    const waiting = agent.call<{
      status: string;
      judgments: { judgments: { id: string }[] };
      unjudged_variants: string[];
      crops: { region_id: string; path: string }[];
    }>("get_feedback", { session: "poster", wait_seconds: 20 });
    expect(
      (await fetch(`${base}/judgments`, { method: "PUT", headers, body: JSON.stringify(judgments) })).status,
    ).toBe(200);
    expect(
      (
        await fetch(`${base}/judge`, {
          method: "POST",
          headers,
          body: JSON.stringify({ person_note: "Bigger." }),
        })
      ).status,
    ).toBe(200);
    const feedback = await waiting;
    expect(feedback.data).toMatchObject({
      status: "judged",
      round: 1,
      person_note: "Bigger.",
      unjudged_variants: [],
    });
    expect(feedback.data.judgments.judgments.map((judgment) => judgment.id)).toEqual(["j1"]);
    expect(feedback.data).toMatchObject({ next_direction: null });
    expect(feedback.guidance).toMatch(/Rated 4 or 5/);
    expect(feedback.guidance).toMatch(/Never invent/);
    // No direction was sent, so the advice on unsteered regions is what it was, and no direction is announced.
    expect(feedback.guidance).toMatch(/Spend the round's exploratory variants here/);
    expect(feedback.guidance).not.toMatch(/chose a direction/);
    // Every note is acted on, rated or not, and a note without a rating is no longer called neutral.
    expect(feedback.guidance).toMatch(/Act on every note, whether or not its judgment carries a rating/);
    expect(feedback.guidance).not.toMatch(/neutral/i);
    expect(feedback.guidance).toMatch(
      /person_note .* the fixed references and the required copy outrank the direction .* the direction outranks your reading of the ratings/,
    );
    // The region the person marked comes back as a crop on disk, and the agent is told to look at it first.
    const cropPath = join(root, "selection/poster/rounds/01/crops/m01-v01.png");
    expect(feedback.data).toMatchObject({
      crops: [
        {
          region_id: "m1",
          variant_id: "v01",
          path: cropPath,
          // The 20 × 10 region at (2, 2) with a 5 px margin, clipped at the top-left corner.
          width_px: 27,
          height_px: 17,
          shows: { x_px: 0, y_px: 0, width_px: 27, height_px: 17 },
        },
      ],
      crops_missing: [],
    });
    expect(readFileSync(cropPath).subarray(1, 4).toString()).toBe("PNG");
    expect(feedback.guidance).toMatch(/Open the crop/);
  });

  test("asking again reuses the crops, and the session with its crops folder is still valid", async () => {
    const cropPath = join(root, "selection/poster/rounds/01/crops/m01-v01.png");
    const writtenAtMs = statSync(cropPath).mtimeMs;
    const again = await agent.call<{ crops: { path: string }[] }>("get_feedback", { session: "poster" });
    expect(again.data.crops.map((crop) => crop.path)).toEqual([cropPath]);
    expect(statSync(cropPath).mtimeMs).toBe(writtenAtMs);
    const reopened = await agent.call<{ issues: unknown[] }>("open_session", { session: "poster" });
    expect(reopened.data.issues).toEqual([]);
  });

  test("a category the person edits between rounds reaches the agent, and it is told to leave the file alone", async () => {
    const categories = {
      schema_version: "1.1.0",
      categories: [
        { id: "tone", name: "Tone", guidance: "Quieter than the last round.", archived: false },
        { id: "colour", name: "Colour", guidance: "Unused.", archived: true },
        { id: "typography", name: "Typography", guidance: "Serif only.", archived: false },
      ],
    };
    const saved = await fetch(`${new URL(reviewUrl).origin}/__selection/sessions/poster/categories`, {
      method: "PUT",
      headers: { [WRITE_HEADER]: "1", "content-type": "application/json" },
      body: JSON.stringify(categories),
    });
    expect(saved.status).toBe(200);
    const reopened = await agent.call<{ categories: unknown[]; issues: unknown[] }>("open_session", {
      session: "poster",
    });
    expect(reopened.data.categories).toEqual(EDITED_CATEGORIES);
    expect(reopened.data.issues).toEqual([]);
    expect(agent.client.getInstructions()).toMatch(/never edit categories\.json/);
  });

  test("round two narrows, and a variant may cite only real judgments", async () => {
    const started = await agent.call<{ variants_path: string; categories: unknown[] }>("start_round", {
      session: "poster",
    });
    expect(started.data.categories).toEqual(EDITED_CATEGORIES);
    expect(started.data).toMatchObject({ previous_direction: null });
    expect(started.guidance).toMatch(/3 to 6/);
    expect(started.guidance).not.toMatch(/chose a direction/);
    expect(started.guidance).toMatch(/Keep the source/);
    expect(started.guidance).toMatch(/saved source/);
    expect(started.guidance).not.toMatch(RENDERER_NAMES);
    const image = render(join(started.data.variants_path, "v01.png"), 160);
    const invented = await agent.call<{ code: string }>("add_variant", {
      session: "poster",
      image_path: image,
      tool: "svg",
      responds_to: ["j-99"],
    });
    expect(invented).toMatchObject({ isError: true, data: { code: "STUDIO_VARIANT_INVALID" } });
    const cited = await agent.call("add_variant", {
      session: "poster",
      image_path: image,
      tool: "svg",
      responds_to: ["j1"],
    });
    expect(cited.data).toMatchObject({ round: 2, variant: { responds_to: ["j1"] } });
  });

  test("list_sessions shows the session with its latest round", async () => {
    const listed = await agent.call<{ sessions: { session: string }[] }>("list_sessions");
    expect(listed.data).toMatchObject({
      root,
      sessions: [{ session: "poster", rounds: 2, latest_round_status: "rendering" }],
    });
  });
});

describe("the direction the person sends with a round", () => {
  /** One round of a new session, sent by the person with `sent` as the judge request's body. */
  async function sendFirstRound(session: string, sent: Record<string, unknown>, judgments?: unknown) {
    const opened = await agent.call<{ url: string }>("open_session", { session, brief: BRIEF });
    const started = await agent.call<{ variants_path: string; previous_direction: unknown }>("start_round", {
      session,
    });
    expect(started.data.previous_direction).toBeNull();
    await agent.call("add_variant", {
      session,
      image_path: render(join(started.data.variants_path, "v01.png"), 90),
      tool: "svg",
    });
    await agent.call("ready_round", { session, summary: "One layout." });
    const base = `${new URL(opened.data.url).origin}/__selection/sessions/${session}/rounds/01`;
    const headers = { [WRITE_HEADER]: "1", "content-type": "application/json" };
    if (judgments) {
      const saved = await fetch(`${base}/judgments`, {
        method: "PUT",
        headers,
        body: JSON.stringify(judgments),
      });
      expect(saved.status).toBe(200);
    }
    const judged = await fetch(`${base}/judge`, { method: "POST", headers, body: JSON.stringify(sent) });
    expect(judged.status).toBe(200);
    const feedback = await agent.call<{ next_direction: string | null }>("get_feedback", { session });
    const next = await agent.call<{ previous_direction: string | null }>("start_round", { session });
    return { feedback, next };
  }
  const at = "2026-12-02T10:00:00.000Z";
  /** The same judgments each time: one rating with a note, and one note without a rating. */
  const judgments = {
    schema_version: "1.2.0",
    round: 1,
    locked: false,
    regions: [
      {
        id: "m1",
        variant_id: "v01",
        number: 1,
        rect: { x_px: 2, y_px: 2, width_px: 20, height_px: 10 },
        element_label: null,
        created_at: at,
      },
    ],
    judgments: [
      {
        id: "j1",
        region_id: "m1",
        rating: 5,
        note: "Keep this.",
        category: null,
        created_at: at,
        updated_at: at,
      },
      {
        id: "j2",
        region_id: "m1",
        rating: 0,
        note: "Too tight.",
        category: null,
        created_at: at,
        updated_at: at,
      },
    ],
  };

  test("identical judgments sent as Wild and as Polish give different directions and different guidance", async () => {
    const wild = await sendFirstRound("wild-poster", { person_note: "Go on.", direction: "wild" }, judgments);
    const polish = await sendFirstRound(
      "polish-poster",
      { person_note: "Go on.", direction: "polish" },
      judgments,
    );
    expect(wild.feedback.data.next_direction).toBe("wild");
    expect(polish.feedback.data.next_direction).toBe("polish");
    expect(wild.next.data.previous_direction).toBe("wild");
    expect(polish.next.data.previous_direction).toBe("polish");

    for (const guidance of [wild.feedback.guidance, wild.next.guidance]) {
      expect(guidance).toMatch(/Wild/);
      expect(guidance).toMatch(/Try approaches unrelated to this round/);
      expect(guidance).not.toMatch(/Change only what the notes ask to be corrected/);
    }
    for (const guidance of [polish.feedback.guidance, polish.next.guidance]) {
      expect(guidance).toMatch(/Polish/);
      expect(guidance).toMatch(/Change only what the notes ask to be corrected/);
      expect(guidance).not.toMatch(/Try approaches unrelated/);
    }
    // The direction stands in for the general advice on breadth, and advises no count.
    for (const guidance of [wild.next.guidance, polish.next.guidance]) {
      expect(guidance).not.toMatch(/3 to 6/);
      expect(guidance).toMatch(/the direction sets no number/);
      expect(guidance).toMatch(/how you applied the direction, and what you could not follow/);
    }
    for (const guidance of [wild.feedback.guidance, polish.feedback.guidance]) {
      expect(guidance).not.toMatch(/Spend the round's exploratory variants here/);
      expect(guidance).toMatch(/Act on every note, whether or not its judgment carries a rating/);
      expect(guidance).toMatch(/state how you applied the direction and what you could not follow/);
      expect(guidance).toMatch(/outrank the direction/);
      // There is a note and there are judgments, so there is something to correct.
      expect(guidance).not.toMatch(/Ask them what to correct/);
    }
  });

  test("Polish with no round note and no judgment tells the agent to ask before rendering", async () => {
    const empty = await sendFirstRound("bare-polish", { direction: "polish" });
    expect(empty.feedback.data).toMatchObject({ next_direction: "polish", person_note: null });
    expect(empty.feedback.guidance).toMatch(
      /nothing to correct\. Ask them what to correct before you render/,
    );
    const noted = await sendFirstRound("noted-polish", {
      person_note: "Fix the kerning.",
      direction: "polish",
    });
    expect(noted.feedback.guidance).not.toMatch(/Ask them what to correct/);
  });
});

describe("flags on whole variants", () => {
  test("a reject and a region rated 5 on the same design both reach the agent, each with its scope", async () => {
    const session = "culled-poster";
    const opened = await agent.call<{ url: string }>("open_session", { session, brief: BRIEF });
    const started = await agent.call<{ variants_path: string }>("start_round", { session });
    for (const [index, shade] of [40, 90, 140].entries()) {
      await agent.call("add_variant", {
        session,
        image_path: render(join(started.data.variants_path, `v0${index + 1}.png`), shade),
        tool: "svg",
      });
    }
    await agent.call("ready_round", { session, summary: "Three layouts." });
    const base = `${new URL(opened.data.url).origin}/__selection/sessions/${session}/rounds/01`;
    const headers = { [WRITE_HEADER]: "1", "content-type": "application/json" };
    const at = "2026-12-02T10:00:00.000Z";
    const judgments = {
      schema_version: "1.5.0",
      round: 1,
      locked: false,
      regions: [
        {
          id: "m1",
          variant_id: "v01",
          number: 1,
          rect: { x_px: 2, y_px: 2, width_px: 20, height_px: 10 },
          element_label: null,
          created_at: at,
        },
      ],
      judgments: [
        { id: "j1", region_id: "m1", rating: 5, note: null, category: null, created_at: at, updated_at: at },
      ],
      flags: [
        { variant_id: "v01", flag: "reject" },
        { variant_id: "v02", flag: "pick" },
      ],
    };
    const put = await fetch(`${base}/judgments`, { method: "PUT", headers, body: JSON.stringify(judgments) });
    expect(put.status).toBe(200);
    expect((await fetch(`${base}/judge`, { method: "POST", headers, body: "{}" })).status).toBe(200);

    const feedback = await agent.call<{
      flags: unknown[];
      judgments: Record<string, unknown> & { judgments: { id: string; rating: number }[] };
      unjudged_variants: string[];
    }>("get_feedback", { session });
    expect(feedback.data.flags).toEqual(judgments.flags);
    expect(feedback.data.judgments).not.toHaveProperty("flags");
    expect(feedback.data.judgments.judgments).toEqual([expect.objectContaining({ id: "j1", rating: 5 })]);
    // v02 has a flag and no region, so the person did say something about it; v03 has neither.
    expect(feedback.data.unjudged_variants).toEqual(["v03"]);
    expect(feedback.guidance).toMatch(/reject: do not continue that design as a whole/);
    expect(feedback.guidance).toMatch(/pick: it is worth continuing/);
    expect(feedback.guidance).toMatch(/A judgment on a region of either still applies to that region/);
    expect(feedback.guidance).toMatch(/no flag and no mark.*not a rejection/);
  });
});

describe("images attached to a note", () => {
  test("an image the person attached reaches the agent as a file it can open, with what to do with it", async () => {
    const session = "attached-poster";
    const opened = await agent.call<{ url: string }>("open_session", { session, brief: BRIEF });
    const started = await agent.call<{ variants_path: string }>("start_round", { session });
    await agent.call("add_variant", {
      session,
      image_path: render(join(started.data.variants_path, "v01.png"), 40),
      tool: "svg",
    });
    await agent.call("ready_round", { session, summary: "One layout." });
    const base = `${new URL(opened.data.url).origin}/__selection/sessions/${session}/rounds/01`;
    const image = solidPng(30, 20, [20, 60, 200]);
    const uploaded = await fetch(`${base}/attachments`, {
      method: "POST",
      headers: { [WRITE_HEADER]: "1", "content-type": "image/png" },
      body: new Uint8Array(image),
    });
    expect(uploaded.status).toBe(200);
    const attachment = (await uploaded.json()) as { file: string; width_px: number; height_px: number };

    const headers = { [WRITE_HEADER]: "1", "content-type": "application/json" };
    const at = "2026-12-02T10:00:00.000Z";
    const judgments = {
      schema_version: "1.5.0",
      round: 1,
      locked: false,
      regions: [
        {
          id: "m1",
          variant_id: "v01",
          number: 1,
          rect: { x_px: 2, y_px: 2, width_px: 20, height_px: 10 },
          element_label: null,
          created_at: at,
        },
      ],
      judgments: [
        {
          id: "j1",
          region_id: "m1",
          rating: 0,
          note: "This blue, #1E4FBF",
          category: { id: "colour", name: "Colour", guidance: "Look at palette." },
          attachments: [attachment],
          created_at: at,
          updated_at: at,
        },
        { id: "j2", region_id: "m1", rating: 4, note: null, category: null, created_at: at, updated_at: at },
      ],
      flags: [],
    };
    const put = await fetch(`${base}/judgments`, { method: "PUT", headers, body: JSON.stringify(judgments) });
    expect(put.status).toBe(200);
    expect((await fetch(`${base}/judge`, { method: "POST", headers, body: "{}" })).status).toBe(200);

    const feedback = await agent.call<{
      judgments: { judgments: { id: string; attachments?: { path: string; width_px: number }[] }[] };
    }>("get_feedback", { session });
    const [noted, plain] = feedback.data.judgments.judgments;
    expect(noted?.attachments).toEqual([
      { ...attachment, path: expect.stringContaining("/rounds/01/attachments/") },
    ]);
    expect(readFileSync(noted?.attachments?.[0]?.path ?? "")).toEqual(image);
    expect(plain).not.toHaveProperty("attachments");
    expect(feedback.guidance).toMatch(/Open every one before acting on that judgment/);
    expect(feedback.guidance).toMatch(/do not copy it or paste it into the design/);
    expect(feedback.guidance).toMatch(/hex colour code in a note.*exact value/);
  });
});

describe("starting in the wrong place", () => {
  test("a reopened server continues a session from the files alone", async () => {
    const { root: demoRoot } = rootWithDemoSession();
    const second = await connectAgent({ root: demoRoot });
    try {
      const opened = await second.call("open_session", { session: "demo" });
      expect(opened.data).toMatchObject({
        created: false,
        rounds: 2,
        latest_round: { number: 2, status: "ready" },
      });
      expect(opened.guidance).toContain("get_feedback");
    } finally {
      await second.close();
    }
  }, 30_000);

  test("an unusable root makes every tool say how to set one", async () => {
    const missing = join(createTemporaryRoot(), "not-here");
    const lost = await connectAgent({ root: missing });
    try {
      const answer = await lost.call<{ code: string; message: string }>("list_sessions");
      expect(answer).toMatchObject({ isError: true, data: { code: "STUDIO_ROOT_UNUSABLE" } });
      expect(answer.data.message).toMatch(/--root/);
      expect(answer.data.message).toMatch(/ARTIFICIAL_SELECTION_ROOT/);
    } finally {
      await lost.close();
    }
  }, 30_000);

  test("a failure nobody planned for still comes back in the agreed shape", async () => {
    const blocked = createTemporaryRoot();
    // A file where the sessions folder belongs: creating a session cannot make its directory.
    writeFileSync(join(blocked, "selection"), "in the way");
    const stuck = await connectAgent({ root: blocked });
    try {
      const answer = await stuck.call<{ code: string; message: string; retryable: boolean }>("open_session", {
        session: "poster",
        brief: BRIEF,
      });
      expect(answer.isError).toBe(true);
      expect(Object.keys(answer.data).sort()).toEqual(["code", "message", "retryable"]);
      expect(answer.data.code).toBe("STUDIO_UNEXPECTED");
    } finally {
      await stuck.close();
    }
  }, 30_000);

  test("without --root the server uses the directory it was started in", async () => {
    const workingDirectory = createTemporaryRoot();
    mkdirSync(join(workingDirectory, "selection"));
    const local = await connectAgent({ workingDirectory });
    try {
      expect((await local.call<{ root: string }>("list_sessions")).data.root).toMatch(
        new RegExp(`${workingDirectory.split("/").at(-1)}$`),
      );
    } finally {
      await local.close();
    }
  }, 30_000);
});
