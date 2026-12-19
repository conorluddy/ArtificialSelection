import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import { Divider } from "./Divider";

test("is a decorative horizontal row border by default", () => {
  const { container } = render(<Divider />);
  const rule = container.firstElementChild as HTMLElement;
  expect(rule.getAttribute("aria-hidden")).toBe("true");
  expect(rule.dataset.orientation).toBe("horizontal");
  expect(rule.dataset.tone).toBe("divider");
});

test("sets the length of a vertical rule", () => {
  const { container } = render(<Divider orientation="vertical" tone="strong" lengthPx={20} />);
  const rule = container.firstElementChild as HTMLElement;
  expect(rule.dataset.tone).toBe("strong");
  expect(rule.style.getPropertyValue("--divider-length")).toBe("20px");
});
