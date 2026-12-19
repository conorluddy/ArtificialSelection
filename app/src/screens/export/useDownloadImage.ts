import { useCallback, useState } from "react";
import type { StudioError } from "../../domain/result";

// === TYPES ===

export type DownloadState =
  | { status: "idle" }
  | { status: "working" }
  | { status: "done" }
  | { status: "failed"; error: StudioError };

// === PUBLIC API ===

/** `<name>-R<round>-V-<nn>.<ext>`, with the session title made file-safe and the extension taken from the image URL. */
export function exportFileName(parts: {
  sessionTitle: string;
  roundNumber: number;
  variantNumber: number;
  imageUrl: string;
}): string {
  const safeTitle =
    parts.sessionTitle
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "design";
  const variant = String(parts.variantNumber).padStart(2, "0");
  return `${safeTitle}-R${parts.roundNumber}-V-${variant}.${extensionOf(parts.imageUrl)}`;
}

/** Saves the image the agent rendered, byte for byte, through a temporary link. */
export function useDownloadImage() {
  const [state, setState] = useState<DownloadState>({ status: "idle" });

  const download = useCallback(async (imageUrl: string, fileName: string) => {
    setState({ status: "working" });
    try {
      const response = await fetch(imageUrl);
      if (!response.ok) {
        throw new Error(`The server answered ${response.status} for the image.`);
      }
      saveBlob(await response.blob(), fileName);
      setState({ status: "done" });
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "The image could not be fetched.";
      setState({
        status: "failed",
        error: { code: "server-unavailable", message: detail, retryable: true },
      });
    }
  }, []);

  return { state, download };
}

// === PRIVATE HELPERS ===

function extensionOf(imageUrl: string): string {
  const path = imageUrl.split(/[?#]/)[0] ?? "";
  return /\.([a-zA-Z0-9]{2,5})$/.exec(path)?.[1]?.toLowerCase() ?? "png";
}

function saveBlob(blob: Blob, fileName: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(objectUrl);
}
