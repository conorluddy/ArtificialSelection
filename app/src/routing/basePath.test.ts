import { describe, expect, test } from "vitest";
import { fromAddress, toAddress } from "./basePath";

describe("addresses under a base path", () => {
  test("served from the root, a route path is its own address", () => {
    expect(toAddress("/w/poster")).toBe("/w/poster");
    expect(fromAddress("/w/poster")).toBe("/w/poster");
  });

  test("served under a sub-path, the base is added on the way out and removed on the way in", () => {
    expect(toAddress("/w/poster/r/01", "/artificialselection")).toBe("/artificialselection/w/poster/r/01");
    expect(fromAddress("/artificialselection/w/poster/r/01", "/artificialselection")).toBe("/w/poster/r/01");
  });

  test("the base itself, with or without its slash, is home", () => {
    expect(fromAddress("/artificialselection/", "/artificialselection")).toBe("/");
    expect(fromAddress("/artificialselection", "/artificialselection")).toBe("/");
    expect(toAddress("/", "/artificialselection")).toBe("/artificialselection/");
  });
});
