import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { AppShell } from "./AppShell";
import { sessionTrail } from "./trail";

describe("AppShell", () => {
  test("the breadcrumb leads from home to the current screen, and its links navigate in place", () => {
    const navigate = vi.fn();
    render(
      <AppShell
        title="Round 2"
        trail={sessionTrail("poster", "Context poster")}
        navigate={navigate}
        theme="dark"
        onToggleTheme={() => undefined}
      >
        content
      </AppShell>,
    );
    const trail = within(screen.getByRole("navigation", { name: "Breadcrumb" }));
    expect(trail.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Home", "/"],
      ["Context poster", "/w/poster"],
    ]);
    expect(trail.getByRole("heading", { name: "Round 2" }).getAttribute("aria-current")).toBe("page");
    const homeLink = trail.getByRole("link", { name: "Home" });
    expect(homeLink.getAttribute("href")).toBe("/");
    fireEvent.click(homeLink);
    expect(navigate).toHaveBeenCalledWith({ name: "home" });
  });

  test("names the theme it switches to", () => {
    render(
      <AppShell
        title="Context poster"
        trail={[]}
        navigate={() => undefined}
        theme="dark"
        onToggleTheme={() => undefined}
      >
        content
      </AppShell>,
    );
    expect(screen.getByRole("button", { name: "Switch to light theme" })).toBeTruthy();
  });
});
