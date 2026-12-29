import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { API_PREFIX, WRITE_HEADER } from "../product.js";
import { createTemporaryRoot, DEMO_FIXTURE_DIRECTORY, solidPng } from "../session/testing.js";
import { startHttpServer } from "./httpServer.js";

const appDirectory = mkdtempSync(join(tmpdir(), "selection-app-"));
writeFileSync(join(appDirectory, "index.html"), "<div id=root></div>");
const root = createTemporaryRoot();
cpSync(DEMO_FIXTURE_DIRECTORY, join(root, "selection", "demo"), { recursive: true });
const sessionBase = `${API_PREFIX}/sessions/demo`;
const writeHeaders = { [WRITE_HEADER]: "1", "content-type": "application/json" };
let origin = "";
let close = async () => {};

beforeAll(async () => {
  const started = await startHttpServer({
    appDirectory,
    context: { rootDirectory: root, now: () => new Date("2026-12-02T12:00:00.000Z") },
    preferredPort: 0,
  });
  if (!started.ok) {
    throw new Error(started.error.message);
  }
  origin = started.value.origin;
  close = started.value.close;
});
afterAll(() => close());

const get = (path: string) => fetch(origin + path);
const judgmentsPath = (round: string) => join(root, "selection/demo/rounds", round, "judgments.json");
const readJudgments = (round: string) => JSON.parse(readFileSync(judgmentsPath(round), "utf8"));

describe("session read endpoints", () => {
  test("reports the sessions root the server was started for", async () => {
    expect(await (await get(`${API_PREFIX}/info`)).json()).toEqual({ app: "artificialselection", root });
  });

  test("GET sessions lists each session with its latest round, newest first", async () => {
    cpSync(DEMO_FIXTURE_DIRECTORY, join(root, "selection", "newer"), { recursive: true });
    const briefPath = join(root, "selection/newer/brief.json");
    const brief = JSON.parse(readFileSync(briefPath, "utf8"));
    writeFileSync(
      briefPath,
      JSON.stringify({ ...brief, title: "Newer study", created_at: "2030-01-01T00:00:00.000Z" }),
    );
    mkdirSync(join(root, "selection", "no-brief"), { recursive: true });
    const body = await (await get(`${API_PREFIX}/sessions`)).json();
    expect(body.sessions.map((entry: { session: string }) => entry.session)).toEqual(["newer", "demo"]);
    expect(body.sessions[1]).toMatchObject({
      title: "Poster study",
      rounds: 2,
      latest_round: "02",
      latest_round_status: "ready",
    });
    expect(typeof body.sessions[1].updated_at).toBe("string");
  });

  test("GET session returns brief, references, rounds and no issues for a valid folder", async () => {
    const body = await (await get(sessionBase)).json();
    expect(body.brief.title).toBe("Poster study");
    expect(body.references.references.length).toBeGreaterThan(0);
    expect(body.rounds.map((round: { number: number }) => round.number)).toEqual([1, 2]);
    expect(body.issues).toEqual([]);
  });

  test("GET session on a damaged folder says what is wrong, where, and how to fix it", async () => {
    cpSync(DEMO_FIXTURE_DIRECTORY, join(root, "selection", "damaged"), { recursive: true });
    writeFileSync(join(root, "selection/damaged/rounds/02/round.json"), "{ not json");
    const response = await get(`${API_PREFIX}/sessions/damaged`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.rounds.map((round: { number: number }) => round.number)).toEqual([1]);
    expect(body.issues).toContainEqual(
      expect.objectContaining({
        code: "STUDIO_SCHEMA_INVALID",
        file: "rounds/02/round.json",
        suggestion: expect.any(String),
      }),
    );
  });

  test("GET round returns the round, its variants and judgments", async () => {
    const body = await (await get(`${sessionBase}/rounds/02`)).json();
    expect(body.round.status).toBe("ready");
    expect(body.variants.map((variant: { id: string }) => variant.id)).toEqual(["v01", "v02"]);
    expect(body.judgments.round).toBe(2);
  });

  test("serves variant images and reference files", async () => {
    const image = await get(`${sessionBase}/rounds/02/variants/v01.png`);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(image.headers.get("content-security-policy")).toContain("sandbox");
    expect((await get(`${sessionBase}/references/palette-swatch.png`)).status).toBe(200);
  });

  test("unknown sessions, rounds and paths are structured 404s", async () => {
    expect(await (await get(`${API_PREFIX}/sessions/missing`)).json()).toMatchObject({
      error: { code: "STUDIO_BRIEF_MISSING", retryable: false },
    });
    expect((await get(`${sessionBase}/rounds/09`)).status).toBe(404);
    const unknown = await get(`${API_PREFIX}/nothing`);
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  test("refuses path traversal and non-image files", async () => {
    expect((await get(`${sessionBase}/references/..%2Fbrief.json`)).status).toBe(404);
    expect((await get(`${sessionBase}/rounds/02/variants/v01.json`)).status).toBe(404);
    expect((await get(`${sessionBase}/rounds/..%2F..%2F02/variants/v01.png`)).status).toBe(404);
    expect((await get(`${API_PREFIX}/sessions/..%2F..`)).status).toBe(400);
  });

  test("does not follow a symlink out of the session", async () => {
    writeFileSync(join(root, "outside.png"), "x");
    symlinkSync(join(root, "outside.png"), join(root, "selection/demo/references/escape.png"));
    expect((await get(`${sessionBase}/references/escape.png`)).status).toBe(404);
  });
});

describe("judgments and judge endpoints", () => {
  const put = (round: string, body: unknown, headers: Record<string, string> = writeHeaders) =>
    fetch(`${origin}${sessionBase}/rounds/${round}/judgments`, {
      method: "PUT",
      headers,
      body: JSON.stringify(body),
    });
  const judge = (body: string, headers: Record<string, string> = writeHeaders) =>
    fetch(`${origin}${sessionBase}/rounds/02/judge`, { method: "POST", headers, body });
  const region = {
    id: "m1",
    variant_id: "v01",
    number: 1,
    rect: { x_px: 10, y_px: 10, width_px: 50, height_px: 40 },
    element_label: null,
    created_at: "2026-12-02T10:00:00.000Z",
  };

  test("PUT needs the write header", async () => {
    expect((await put("02", readJudgments("02"), {})).status).toBe(403);
  });

  test("PUT refuses a judged round with 409 and a structured error", async () => {
    const response = await put("01", readJudgments("01"));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { code: "STUDIO_JUDGMENTS_LOCKED", retryable: false },
    });
  });

  test("PUT rejects judgments that break a session rule and leaves the file unchanged", async () => {
    const before = readFileSync(judgmentsPath("02"), "utf8");
    const response = await put("02", {
      ...readJudgments("02"),
      regions: [{ ...region, variant_id: "ghost" }],
    });
    expect(response.status).toBe(422);
    const body = await response.json();
    expect(body.error.code).toBe("STUDIO_JUDGMENTS_REFERENCE");
    expect(body.issues).toHaveLength(1);
    expect(readFileSync(judgmentsPath("02"), "utf8")).toBe(before);
  });

  test("PUT rejects a malformed document and a body that is not JSON", async () => {
    const before = readFileSync(judgmentsPath("02"), "utf8");
    expect((await put("02", { ...readJudgments("02"), regions: "none" })).status).toBe(400);
    const notJson = await fetch(`${origin}${sessionBase}/rounds/02/judgments`, {
      method: "PUT",
      headers: writeHeaders,
      body: "{",
    });
    expect(notJson.status).toBe(400);
    expect(readFileSync(judgmentsPath("02"), "utf8")).toBe(before);
  });

  test("PUT stores flags on whole variants, and refuses one on a variant the round does not have", async () => {
    const flags = [
      { variant_id: "v01", flag: "reject" },
      { variant_id: "v02", flag: "pick" },
    ];
    const saved = await put("02", { ...readJudgments("02"), flags });
    expect(saved.status).toBe(200);
    expect(readJudgments("02")).toMatchObject({ flags, regions: [], judgments: [] });

    const before = readFileSync(judgmentsPath("02"), "utf8");
    const ghost = await put("02", { ...readJudgments("02"), flags: [{ variant_id: "v09", flag: "pick" }] });
    expect(ghost.status).toBe(422);
    expect((await ghost.json()).error.code).toBe("STUDIO_JUDGMENTS_REFERENCE");
    const twice = await put("02", {
      ...readJudgments("02"),
      flags: [
        { variant_id: "v01", flag: "pick" },
        { variant_id: "v01", flag: "reject" },
      ],
    });
    expect(twice.status).toBe(422);
    expect(
      (await put("02", { ...readJudgments("02"), flags: [{ variant_id: "v01", flag: "none" }] })).status,
    ).toBe(400);
    expect(readFileSync(judgmentsPath("02"), "utf8")).toBe(before);
  });

  test("PUT stores valid judgments, then judge locks the round", async () => {
    const judgment = {
      id: "j1",
      region_id: "m1",
      rating: 4,
      note: "Good",
      category: null,
      created_at: "2026-12-02T10:00:00.000Z",
      updated_at: "2026-12-02T10:00:00.000Z",
    };
    const saved = await put("02", { ...readJudgments("02"), regions: [region], judgments: [judgment] });
    expect(saved.status).toBe(200);
    expect(readJudgments("02").judgments).toHaveLength(1);

    expect((await judge("{}", {})).status).toBe(403);
    const roundPath = join(root, "selection/demo/rounds/02/round.json");
    const before = readFileSync(roundPath, "utf8");
    for (const direction of ["wider", "Refine", 2, ["refine"]]) {
      const refused = await judge(JSON.stringify({ person_note: "Go on.", direction }));
      expect(refused.status).toBe(400);
      const { error } = await refused.json();
      expect(error.code).toBe("INVALID_ARGUMENT");
      expect(error.message).toContain("wild, explore, refine, polish, or null");
    }
    expect(readFileSync(roundPath, "utf8")).toBe(before);

    const judged = await judge(JSON.stringify({ person_note: "Go on.", direction: "refine" }));
    expect(judged.status).toBe(200);
    expect((await judged.json()).round).toMatchObject({
      status: "judged",
      person_note: "Go on.",
      next_direction: "refine",
      judged_at: "2026-12-02T12:00:00.000Z",
    });
    expect(readJudgments("02").locked).toBe(true);
    expect(JSON.parse(readFileSync(roundPath, "utf8"))).toMatchObject({
      schema_version: "1.5.0",
      next_direction: "refine",
    });

    // The flags set earlier were sent with the round, and are locked with it.
    expect(readJudgments("02").flags).toEqual([
      { variant_id: "v01", flag: "reject" },
      { variant_id: "v02", flag: "pick" },
    ]);
    expect((await put("02", { ...readJudgments("02"), locked: false, flags: [] })).status).toBe(409);

    // The direction locks with the judgments: a second send cannot change it.
    expect((await judge(JSON.stringify({ direction: "wild" }))).status).toBe(409);
    expect(JSON.parse(readFileSync(roundPath, "utf8")).next_direction).toBe("refine");
    expect((await judge("{}")).status).toBe(409);
    expect((await put("02", readJudgments("02"))).status).toBe(409);
  });
});

describe("attachments endpoints", () => {
  // Its own copy of the fixture, so the round is still ready whatever the tests above did.
  const base = `${API_PREFIX}/sessions/attach`;
  const directory = join(root, "selection/attach/rounds/02/attachments");
  const png = solidPng(40, 30, [200, 30, 30]);
  const upload = (
    round: string,
    body: Uint8Array | string,
    headers: Record<string, string> = uploadHeaders,
  ) =>
    fetch(`${origin}${base}/rounds/${round}/attachments`, {
      method: "POST",
      headers,
      // A copy over its own buffer, which is what fetch accepts as a body.
      body: typeof body === "string" ? body : new Uint8Array(body),
    });
  const uploadHeaders = { [WRITE_HEADER]: "1", "content-type": "image/png" };
  beforeAll(() => {
    cpSync(DEMO_FIXTURE_DIRECTORY, join(root, "selection", "attach"), { recursive: true });
  });

  test("POST stores the image once, answers how to cite it, and GET serves it back", async () => {
    const first = await upload("02", png);
    expect(first.status).toBe(200);
    const attachment = await first.json();
    expect(attachment).toEqual({
      file: expect.stringMatching(/^[0-9a-f]{64}\.png$/),
      width_px: 40,
      height_px: 30,
    });
    expect(await (await upload("02", png)).json()).toEqual(attachment);
    expect(readdirSync(directory)).toEqual([attachment.file]);

    const served = await get(`${base}/rounds/02/attachments/${attachment.file}`);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await served.arrayBuffer())).toEqual(png);
  });

  test("POST needs the write header and the POST method", async () => {
    expect((await upload("02", png, { "content-type": "image/png" })).status).toBe(403);
    const put = await fetch(`${origin}${base}/rounds/02/attachments`, {
      method: "PUT",
      headers: uploadHeaders,
      body: new Uint8Array(png),
    });
    expect(put.status).toBe(405);
  });

  test("POST refuses what is not a PNG, JPEG or WebP, whatever it is called", async () => {
    const before = readdirSync(directory);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
    for (const body of [svg, "plain text", ""]) {
      const refused = await upload("02", body);
      expect(refused.status).toBe(400);
      expect((await refused.json()).error.code).toBe("STUDIO_ATTACHMENT_FORMAT");
    }
    expect(readdirSync(directory)).toEqual(before);
  });

  test("POST refuses an image over 10 MB with 413", async () => {
    const before = readdirSync(directory);
    const refused = await upload("02", Buffer.concat([png, Buffer.alloc(11 * 1024 * 1024)]));
    expect(refused.status).toBe(413);
    expect((await refused.json()).error.message).toContain("10 MB");
    expect(readdirSync(directory)).toEqual(before);
  });

  test("POST refuses a judged round with 409", async () => {
    const refused = await upload("01", png);
    expect(refused.status).toBe(409);
    expect((await refused.json()).error.code).toBe("STUDIO_JUDGMENTS_LOCKED");
  });

  test("GET serves only files an upload could have named", async () => {
    writeFileSync(join(directory, "notes.png"), png);
    writeFileSync(join(directory, `${"a".repeat(64)}.svg`), "<svg/>");
    expect((await get(`${base}/rounds/02/attachments/notes.png`)).status).toBe(404);
    expect((await get(`${base}/rounds/02/attachments/${"a".repeat(64)}.svg`)).status).toBe(404);
    expect((await get(`${base}/rounds/02/attachments/${"b".repeat(64)}.png`)).status).toBe(404);
    rmSync(join(directory, "notes.png"));
    rmSync(join(directory, `${"a".repeat(64)}.svg`));
  });
});

describe("categories endpoint", () => {
  const categoriesPath = join(root, "selection/demo/categories.json");
  const list = (...names: string[]) => ({
    schema_version: "1.1.0",
    categories: names.map((name) => ({ id: name.toLowerCase(), name, guidance: "", archived: false })),
  });
  const put = (body: string, headers: Record<string, string> = writeHeaders, method = "PUT") =>
    fetch(`${origin}${sessionBase}/categories`, { method, headers, body });

  test("a session with no categories file describes its categories as null", async () => {
    expect((await (await get(sessionBase)).json()).categories).toBeNull();
  });

  test("PUT needs the write header and the PUT method, and writes nothing without them", async () => {
    expect((await put(JSON.stringify(list("Type")), {})).status).toBe(403);
    expect((await put(JSON.stringify(list("Type")), writeHeaders, "POST")).status).toBe(405);
    expect((await get(`${sessionBase}/categories`)).status).toBe(405);
    expect(existsSync(categoriesPath)).toBe(false);
  });

  test("PUT refuses a list with a repeated name and a body that is not JSON, and writes nothing", async () => {
    const repeated = await put(JSON.stringify(list("Type", "type")));
    expect(repeated.status).toBe(400);
    expect(await repeated.json()).toMatchObject({
      error: { code: "STUDIO_SCHEMA_INVALID", retryable: false },
    });
    expect((await put("{")).status).toBe(400);
    expect(existsSync(categoriesPath)).toBe(false);
  });

  test("PUT stores the list, and the session then describes it in the same order", async () => {
    const saved = await put(JSON.stringify(list("Tone", "Type")));
    expect(saved.status).toBe(200);
    expect((await saved.json()).categories).toEqual(list("Tone", "Type"));
    const described = await (await get(sessionBase)).json();
    expect(described.categories.categories.map((entry: { name: string }) => entry.name)).toEqual([
      "Tone",
      "Type",
    ]);
    expect(described.issues).toEqual([]);
    rmSync(categoriesPath);
  });
});

describe("writes that arrive at awkward moments", () => {
  test("a write to a folder in an odd state gets an answer and the server keeps running", async () => {
    cpSync(DEMO_FIXTURE_DIRECTORY, join(root, "selection", "odd"), { recursive: true });
    const variants = join(root, "selection/odd/rounds/02/variants");
    symlinkSync(join(root, "nowhere.png"), join(variants, "ghost.png"));
    rmSync(join(root, "selection/odd/references"), { recursive: true });
    writeFileSync(join(root, "selection/odd/references"), "a file where a folder belongs");
    const body = readFileSync(join(root, "selection/odd/rounds/02/judgments.json"), "utf8");
    const response = await fetch(`${origin}${API_PREFIX}/sessions/odd/rounds/02/judgments`, {
      method: "PUT",
      headers: writeHeaders,
      body,
    });
    expect(response.status).toBeLessThan(500);
    expect((await get(`${API_PREFIX}/sessions/odd`)).status).toBe(200);
  });

  test("a second send that overlaps the first is refused, so the round is judged once", async () => {
    cpSync(DEMO_FIXTURE_DIRECTORY, join(root, "selection", "twice"), { recursive: true });
    const { port } = new URL(origin);
    const slowBody = JSON.stringify({ person_note: "second" });
    // The slow request sends its headers and half its body, then waits while a whole request completes.
    const slow = new Promise<number | undefined>((done) => {
      const request = httpRequest(
        {
          host: "127.0.0.1",
          port,
          path: `${API_PREFIX}/sessions/twice/rounds/02/judge`,
          method: "POST",
          headers: { ...writeHeaders, "content-length": Buffer.byteLength(slowBody) },
        },
        (response) => {
          response.resume();
          done(response.statusCode);
        },
      );
      request.write(slowBody.slice(0, 5));
      setTimeout(() => request.end(slowBody.slice(5)), 400);
    });
    await new Promise((wait) => setTimeout(wait, 100));
    const fast = await fetch(`${origin}${API_PREFIX}/sessions/twice/rounds/02/judge`, {
      method: "POST",
      headers: writeHeaders,
      body: JSON.stringify({ person_note: "first" }),
    });
    expect(fast.status).toBe(200);
    expect(await slow).toBe(409);
    const round = JSON.parse(readFileSync(join(root, "selection/twice/rounds/02/round.json"), "utf8"));
    // A send that names no direction records that there is none.
    expect(round).toMatchObject({ status: "judged", person_note: "first", next_direction: null });
  });
});

describe("events", () => {
  test("pushes a change event when the session folder changes", async () => {
    const controller = new AbortController();
    const response = await fetch(`${origin}${sessionBase}/events`, { signal: controller.signal });
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    let received = "";
    setTimeout(() => writeFileSync(join(root, "selection/demo/rounds/02/touch.txt"), "x"), 200);
    while (reader && !received.includes("event: change")) {
      const chunk = await reader.read();
      if (chunk.done) {
        break;
      }
      received += decoder.decode(chunk.value);
    }
    controller.abort();
    expect(received).toContain("event: open");
    expect(received).toContain("event: change");
  });
});

describe("reference endpoints", () => {
  const base = `${API_PREFIX}/sessions/refs`;
  const png = solidPng(40, 30, [20, 120, 220]);
  const manifest = () =>
    JSON.parse(readFileSync(join(root, "selection/refs/references/references.json"), "utf8")).references;
  const upload = (body: Buffer | string, headers: Record<string, string> = {}) =>
    fetch(`${origin}${base}/references`, {
      method: "POST",
      headers: { [WRITE_HEADER]: "1", "content-type": "image/png", ...headers },
      body: typeof body === "string" ? body : new Uint8Array(body),
    });
  const edit = (id: string, body: unknown) =>
    fetch(`${origin}${base}/references/${id}`, {
      method: "PUT",
      headers: writeHeaders,
      body: JSON.stringify(body),
    });
  beforeAll(() => {
    cpSync(DEMO_FIXTURE_DIRECTORY, join(root, "selection", "refs"), { recursive: true });
  });

  test("POST adds the image as a guide named after the browser's file name, and GET serves it", async () => {
    const added = await upload(png, { "x-selection-file-name": encodeURIComponent("Étude bleue.png") });
    expect(added.status).toBe(200);
    expect(await added.json()).toMatchObject({
      created: true,
      reference: {
        id: "etude-bleue",
        role: "guide",
        note: null,
        provenance: { kind: "page", file_name: "Étude bleue.png" },
      },
    });
    const served = await get(`${base}/references/etude-bleue.png`);
    expect(Buffer.from(await served.arrayBuffer())).toEqual(png);
  });

  test("POST of the same image stores nothing new and answers the existing reference", async () => {
    const again = await upload(png);
    expect(await again.json()).toMatchObject({ created: false, reference: { id: "etude-bleue" } });
    expect(manifest()).toHaveLength(2);
  });

  test("PUT stores the person's note and role, retires and restores", async () => {
    const saved = await edit("etude-bleue", {
      role: "fixed",
      note: "The type, not the colour",
      retired: false,
    });
    expect(await saved.json()).toMatchObject({
      changed: true,
      reference: { role: "fixed", note: "The type, not the colour", set_on_page: ["note", "role"] },
    });
    await edit("etude-bleue", { role: "fixed", note: "The type, not the colour", retired: true });
    expect(manifest()[1].retired_at).toBe("2026-12-02T12:00:00.000Z");
    await edit("etude-bleue", { role: "fixed", note: "The type, not the colour", retired: false });
    expect(manifest()[1].retired_at).toBeNull();
  });

  test("a PDF and an oversized image are refused with a reason, and the folder is unchanged", async () => {
    const before = readdirSync(join(root, "selection/refs/references"));
    const pdf = await upload("%PDF-1.7");
    expect(pdf.status).toBe(400);
    expect((await pdf.json()).error.code).toBe("STUDIO_REFERENCE_FORMAT");
    const large = await upload(Buffer.concat([png, Buffer.alloc(10 * 1024 * 1024)]));
    expect(large.status).toBe(413);
    expect((await large.json()).error.message).toMatch(/at most 10 MB/);
    expect(readdirSync(join(root, "selection/refs/references"))).toEqual(before);
  });

  test("writes need the write header, and an unknown reference or a malformed edit is refused", async () => {
    expect((await upload(png, { [WRITE_HEADER]: "0" })).status).toBe(403);
    expect((await edit("nope", { role: "guide", note: null, retired: false })).status).toBe(400);
    expect((await edit("etude-bleue", { role: "loud" })).status).toBe(400);
  });

  test("POST from-variant makes a variant of the session a reference, identical to its image", async () => {
    const fromVariant = (body: unknown) =>
      fetch(`${origin}${base}/references/from-variant`, {
        method: "POST",
        headers: writeHeaders,
        body: JSON.stringify(body),
      });
    const added = await fromVariant({ round: 2, variant_id: "v01" });
    expect(await added.json()).toMatchObject({
      created: true,
      reference: {
        id: "r02-v01",
        provenance: { kind: "variant", session: "refs", round: 2, variant_id: "v01" },
      },
    });
    const served = await get(`${base}/references/r02-v01.png`);
    expect(Buffer.from(await served.arrayBuffer())).toEqual(
      readFileSync(join(root, "selection/refs/rounds/02/variants/v01.png")),
    );
    expect((await fromVariant({ round: 2, variant_id: "nope" })).status).toBe(400);
  });
});
