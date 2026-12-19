import { copyFileSync, cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { roundDirectoryName, SESSION_PATHS } from "../src/session/contract";
import { describeRound, describeSession } from "../src/session/describeSession";
import { listDirectories } from "../src/session/sessionFiles";

// Turns committed session folders into what the project site reads, since it has no server behind it:
//   <out>/demo/sessions.json                 every session, in the shape the page's in-memory server holds
//   <out>/demo/<session>/rounds/<NN>/variants/…  and  <out>/demo/<session>/references/…   the images
//   <out>/404.html                           a copy of index.html, so a deep link opens the page on GitHub Pages
// Usage: tsx scripts/exportSiteSessions.ts <sessions folder> <built site folder>
// Prints one JSON event: { data, changes, warnings }, or { code, message, retryable } and exit 1.

const [sessionsArgument, outputArgument] = process.argv.slice(2);
if (!sessionsArgument || !outputArgument) {
  exitWith(
    "INVALID_ARGUMENT",
    "Usage: tsx scripts/exportSiteSessions.ts <sessions folder> <built site folder>",
  );
}
const sessionsDirectory = resolve(sessionsArgument);
const outputDirectory = resolve(outputArgument);
if (!existsSync(join(outputDirectory, "index.html"))) {
  exitWith(
    "SITE_NOT_BUILT",
    `${outputDirectory} has no index.html. Build the page first: pnpm build:pages does both.`,
  );
}

const demoDirectory = join(outputDirectory, "demo");
const changes: string[] = [];
const sessions = listDirectories(sessionsDirectory).map((name) => {
  const sessionDirectory = join(sessionsDirectory, name);
  const { rounds, ...session } = describeSession(sessionDirectory);
  if (session.issues.length > 0) {
    const [first] = session.issues;
    exitWith(
      "STUDIO_SESSION_INVALID",
      `site session ${name} has ${session.issues.length} problem(s). First: ${first?.file}${first?.path} ${first?.message} ${first?.suggestion ?? ""}`,
    );
  }
  const roundsDirectory = join(sessionDirectory, SESSION_PATHS.rounds);
  cpSync(roundsDirectory, join(demoDirectory, name, SESSION_PATHS.rounds), {
    recursive: true,
    filter: (source) => !source.endsWith(".json"),
  });
  const referencesDirectory = join(sessionDirectory, SESSION_PATHS.references);
  if (existsSync(referencesDirectory)) {
    cpSync(referencesDirectory, join(demoDirectory, name, SESSION_PATHS.references), {
      recursive: true,
      filter: (source) => !source.endsWith(".json"),
    });
  }
  changes.push(`demo/${name}/`);
  return {
    session,
    rounds: rounds.map((round) =>
      describeRound(join(roundsDirectory, roundDirectoryName(round.number)), round),
    ),
  };
});
if (sessions.length === 0) {
  exitWith(
    "SITE_NO_SESSIONS",
    `No session folders in ${sessionsDirectory}. Copy one there from a selection/ folder.`,
  );
}

mkdirSync(demoDirectory, { recursive: true });
writeFileSync(join(demoDirectory, "sessions.json"), JSON.stringify(sessions));
copyFileSync(join(outputDirectory, "index.html"), join(outputDirectory, "404.html"));
console.log(
  JSON.stringify({
    data: {
      output: outputDirectory,
      sessions: sessions.map(({ session, rounds }) => ({ session: session.session, rounds: rounds.length })),
    },
    changes: [...changes, "demo/sessions.json", "404.html"],
    warnings: [],
  }),
);

function exitWith(code: string, message: string): never {
  console.error(JSON.stringify({ code, message, retryable: false }));
  process.exit(1);
}
