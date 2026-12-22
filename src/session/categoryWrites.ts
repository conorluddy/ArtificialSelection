import { join } from "node:path";
import { SESSION_PATHS } from "./contract.js";
import { validateSession } from "./readSession.js";
import { type CategoriesRecord, categoriesRecordSchema } from "./records.js";
import { fail, failWithIssues, ok, type Result } from "./result.js";
import { snapshotFile, writeJson } from "./sessionFiles.js";

// The person's category list, written by the review page. This is the only writer of categories.json; the
// agent reads the list and never changes it.

// === PUBLIC API ===

/** Replaces the session's category list. A refused write leaves the file as it was, absent included. */
export function putCategories(sessionDirectory: string, body: unknown): Result<CategoriesRecord> {
  const parsed = categoriesRecordSchema.safeParse(body);
  if (!parsed.success) {
    const [first] = parsed.error.issues;
    return fail(
      "STUDIO_SCHEMA_INVALID",
      `Categories rejected: ${first?.path.join("/") ?? ""} ${first?.message ?? "invalid"}`,
    );
  }
  const path = join(sessionDirectory, SESSION_PATHS.categories);
  const restore = snapshotFile(path);
  writeJson(path, parsed.data);
  const issues = validateSession(sessionDirectory);
  if (issues.length > 0) {
    restore();
    return failWithIssues(issues[0]?.code ?? "STUDIO_SCHEMA_INVALID", "Categories rejected", issues);
  }
  return ok(parsed.data);
}
