import type { Rating } from "@ui";
import type { Polarity } from "./studio.types";

// === PUBLIC API ===

/** 1–2 negative, 3 neutral, 4–5 positive, 0 unrated. Neutral never includes unrated. */
export function polarityOf(rating: Rating): Polarity {
  if (rating === 0) {
    return "unrated";
  }
  if (rating <= 2) {
    return "negative";
  }
  return rating === 3 ? "neutral" : "positive";
}
