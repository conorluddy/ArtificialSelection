import { type RefObject, useEffect, useRef } from "react";

// === PUBLIC API ===

/**
 * Shows a <dialog> as a modal for as long as it is mounted: focus stays inside it, the page behind is inert, and
 * focus goes back to what opened it. Escape reaches the dialog as `onCancel`.
 */
export function useModalDialog(): RefObject<HTMLDialogElement> {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    if (dialog && !dialog.open) {
      // No showModal where there is no layout (tests): the dialog is shown in place.
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
    }
    return () => {
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
    };
  }, []);
  return dialogRef;
}
