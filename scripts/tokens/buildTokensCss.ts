import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { compileTokensCss } from "./compileTokensCss";
import { readTokenFile } from "./readTokenFile";

// Writes app/ui/tokens.css (git-ignored) from app/ui/tokens/tokens.json. The app imports the result.

const OUTPUT_PATH = fileURLToPath(new URL("../../app/ui/tokens.css", import.meta.url));

mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
writeFileSync(OUTPUT_PATH, compileTokensCss(readTokenFile()));
console.log(`Wrote ${OUTPUT_PATH}`);
