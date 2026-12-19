import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createTemporaryRoot } from "../session/testing.js";
import { type RunningHttpServer, sessionUrl, startHttpServer } from "./httpServer.js";

const appDirectory = mkdtempSync(join(tmpdir(), "selection-app-"));
mkdirSync(join(appDirectory, "assets"));
writeFileSync(join(appDirectory, "index.html"), "<div id=root></div>");
writeFileSync(join(appDirectory, "assets", "app.js"), "export {}");
const context = { rootDirectory: createTemporaryRoot(), now: () => new Date() };
const running: RunningHttpServer[] = [];

async function start(preferredPort: number): Promise<RunningHttpServer> {
  const started = await startHttpServer({ appDirectory, context, preferredPort });
  if (!started.ok) {
    throw new Error(started.error.message);
  }
  running.push(started.value);
  return started.value;
}

let origin = "";
beforeAll(async () => {
  origin = (await start(0)).origin;
});
afterAll(() => Promise.all(running.map((server) => server.close())));

describe("review page server", () => {
  test("serves the app and falls back to index.html for the page's own routes", async () => {
    expect(await (await fetch(`${origin}/assets/app.js`)).text()).toBe("export {}");
    expect(await (await fetch(`${origin}/w/session-a/r/session-a-r1`)).text()).toBe("<div id=root></div>");
    expect((await fetch(`${origin}/assets/missing.js`)).status).toBe(404);
  });

  test("does not serve files outside the app folder", async () => {
    writeFileSync(join(appDirectory, "..", "secret.json"), "{}");
    expect((await fetch(`${origin}/..%2Fsecret.json`)).status).toBe(404);
    expect(await (await fetch(`${origin}/..%2F..%2Fetc%2Fpasswd`)).text()).toBe("<div id=root></div>");
  });

  test("refuses a foreign Host header", async () => {
    const status = await new Promise<number | undefined>((done) => {
      request(`${origin}/`, { headers: { host: "evil.example" } }, (response) => {
        response.resume();
        done(response.statusCode);
      }).end();
    });
    expect(status).toBe(403);
  });

  test("takes a free port when the preferred one is busy, and reports the real one", async () => {
    const first = await start(0);
    const second = await start(first.port);
    expect(second.port).not.toBe(first.port);
    expect(second.origin).toBe(`http://127.0.0.1:${second.port}`);
    expect((await fetch(`${second.origin}/`)).status).toBe(200);
  });

  test("a session's address opens the page on that session", () => {
    expect(sessionUrl("http://127.0.0.1:5174", "launch-poster")).toBe(
      "http://127.0.0.1:5174/?session=launch-poster",
    );
  });
});
