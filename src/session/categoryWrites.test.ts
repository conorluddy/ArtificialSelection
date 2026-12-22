import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { putCategories } from "./categoryWrites.js";
import { SESSION_SCHEMA_VERSION } from "./contract.js";
import { activeCategories, describeSession } from "./describeSession.js";
import { validateSession } from "./readSession.js";
import { editJson, rootWithDemoSession } from "./testing.js";

const category = (id: string, name: string, archived = false) => ({
  id,
  name,
  guidance: `Look at ${name}.`,
  archived,
});
const list = (...categories: unknown[]) => ({ schema_version: SESSION_SCHEMA_VERSION, categories });

describe("the person's category list", () => {
  test("a valid list is written to categories.json and the session stays valid", () => {
    const { session } = rootWithDemoSession();
    const saved = putCategories(session, list(category("type", "Type"), category("old", "Old", true)));
    expect(saved.ok).toBe(true);
    expect(JSON.parse(readFileSync(join(session, "categories.json"), "utf8"))).toEqual(
      list(category("type", "Type"), category("old", "Old", true)),
    );
    expect(validateSession(session)).toEqual([]);
    expect(describeSession(session).categories?.categories.map(({ id }) => id)).toEqual(["type", "old"]);
  });

  test("a refused list leaves an absent file absent", () => {
    const { session } = rootWithDemoSession();
    const refused = putCategories(session, list(category("a", "Same"), category("b", "same")));
    expect(refused).toMatchObject({ ok: false, error: { code: "STUDIO_SCHEMA_INVALID", retryable: false } });
    expect(existsSync(join(session, "categories.json"))).toBe(false);
  });

  test("a refused list leaves an existing file as it was", () => {
    const { session } = rootWithDemoSession();
    putCategories(session, list(category("type", "Type")));
    const before = readFileSync(join(session, "categories.json"), "utf8");
    expect(putCategories(session, { categories: [] }).ok).toBe(false);
    expect(readFileSync(join(session, "categories.json"), "utf8")).toBe(before);
  });

  test("a write to a session that is otherwise damaged is refused and put back", () => {
    const { session } = rootWithDemoSession();
    editJson(join(session, "brief.json"), (brief) => {
      brief.title = "";
    });
    const refused = putCategories(session, list(category("type", "Type")));
    expect(refused.ok).toBe(false);
    expect(existsSync(join(session, "categories.json"))).toBe(false);
  });

  test("a damaged file is reported with its name and a suggestion, like any other record", () => {
    const { session } = rootWithDemoSession();
    writeFileSync(join(session, "categories.json"), JSON.stringify(list({ id: "a" })));
    const issues = validateSession(session);
    expect(issues.length).toBeGreaterThan(0);
    for (const issue of issues) {
      expect(issue).toMatchObject({ code: "STUDIO_SCHEMA_INVALID", file: "categories.json" });
      expect(issue.path).toMatch(/^\/categories\/0/);
      expect(issue.suggestion).toBeTruthy();
    }
    expect(describeSession(session).categories).toBeNull();
  });
});

describe("the categories the agent is shown", () => {
  test("no file means the default list", () => {
    expect(activeCategories(null).map(({ id }) => id)).toEqual([
      "typography",
      "colour",
      "layout",
      "imagery",
      "hierarchy",
      "tone",
    ]);
  });

  test("a list is shown in the person's order, without archived ones or the archived flag", () => {
    const record = list(category("b", "Second"), category("x", "Gone", true), category("a", "First"));
    expect(activeCategories(record as Parameters<typeof activeCategories>[0])).toEqual([
      { id: "b", name: "Second", guidance: "Look at Second." },
      { id: "a", name: "First", guidance: "Look at First." },
    ]);
  });
});
