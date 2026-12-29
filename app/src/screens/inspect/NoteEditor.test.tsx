import { cleanup, render } from "@testing-library/react";
import { StrictMode, useRef } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { useRunOnUnmount } from "./NoteEditor";

afterEach(cleanup);

function Draft({ save }: { save: (() => void) | null }) {
  const pending = useRef(save);
  pending.current = save;
  useRunOnUnmount(pending);
  return null;
}

/** The save waits a moment after an unmount, to see whether the component comes straight back. */
const aMoment = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("useRunOnUnmount", () => {
  // StrictMode unmounts and remounts every component once as it appears, as the page does in development.
  test("something to save from the first render is saved once, when the component goes, not when it appears", async () => {
    const save = vi.fn();
    const { unmount } = render(
      <StrictMode>
        <Draft save={save} />
      </StrictMode>,
    );
    await aMoment();
    expect(save).not.toHaveBeenCalled();
    unmount();
    await aMoment();
    expect(save).toHaveBeenCalledOnce();
  });

  test("what there is to save when the component goes is what runs", async () => {
    const early = vi.fn();
    const late = vi.fn();
    const { rerender, unmount } = render(<Draft save={early} />);
    rerender(<Draft save={late} />);
    unmount();
    await aMoment();
    expect(early).not.toHaveBeenCalled();
    expect(late).toHaveBeenCalledOnce();
  });

  test("nothing to save runs nothing", async () => {
    const { unmount } = render(
      <StrictMode>
        <Draft save={null} />
      </StrictMode>,
    );
    unmount();
    await aMoment();
  });
});
