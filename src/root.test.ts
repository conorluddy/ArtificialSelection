import { describe, expect, test } from "vitest";
import { readServerSettings } from "./root.js";
import { createTemporaryRoot } from "./session/testing.js";

const here = createTemporaryRoot();

describe("where sessions live", () => {
  test("defaults to the directory the server was started in, on the default port", () => {
    expect(readServerSettings([], {}, here)).toEqual({
      root: { ok: true, value: here },
      preferredPort: 5174,
    });
  });

  test("--root wins over the environment variable, which wins over the working directory", () => {
    const fromFlag = createTemporaryRoot();
    const fromEnvironment = createTemporaryRoot();
    const environment = { ARTIFICIAL_SELECTION_ROOT: fromEnvironment };
    expect(readServerSettings(["--root", fromFlag], environment, here).root).toEqual({
      ok: true,
      value: fromFlag,
    });
    expect(readServerSettings([`--root=${fromFlag}`], environment, here).root).toEqual({
      ok: true,
      value: fromFlag,
    });
    expect(readServerSettings([], environment, here).root).toEqual({ ok: true, value: fromEnvironment });
  });

  test("a host that starts servers at the filesystem root is told how to set one", () => {
    const { root } = readServerSettings([], {}, "/");
    expect(root).toMatchObject({ ok: false, error: { code: "STUDIO_ROOT_UNUSABLE", retryable: false } });
    expect(root.ok ? "" : root.error.message).toMatch(
      /no project directory.*--root.*ARTIFICIAL_SELECTION_ROOT/s,
    );
  });

  test("a root that does not exist is refused rather than created", () => {
    expect(readServerSettings(["--root", `${here}/missing`], {}, here).root).toMatchObject({
      ok: false,
      error: { code: "STUDIO_ROOT_UNUSABLE", message: expect.stringContaining("not a directory") },
    });
  });

  test("the port comes from --port, then the environment; nonsense falls back to the default", () => {
    expect(
      readServerSettings(["--port", "6001"], { ARTIFICIAL_SELECTION_PORT: "6002" }, here).preferredPort,
    ).toBe(6001);
    expect(readServerSettings([], { ARTIFICIAL_SELECTION_PORT: "6002" }, here).preferredPort).toBe(6002);
    expect(readServerSettings(["--port", "0"], {}, here).preferredPort).toBe(0);
    expect(readServerSettings(["--port", "many"], {}, here).preferredPort).toBe(5174);
    expect(readServerSettings([], { ARTIFICIAL_SELECTION_PORT: "" }, here).preferredPort).toBe(5174);
    expect(readServerSettings(["--root", "--port", "6001"], {}, here)).toMatchObject({
      root: { ok: true, value: here },
      preferredPort: 6001,
    });
  });
});
