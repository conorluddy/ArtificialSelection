import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { JudgmentsRecord, RoundRecord, VariantRecord } from "@session/records";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { asId, type WorkspaceId } from "../domain/ids";
import type { Result } from "../domain/result";
import {
  createStudioServices,
  type StudioServices,
  StudioServicesTestProvider,
} from "../services/StudioServices";
import { ThemeProvider } from "../theme/ThemeContext";
import {
  createMemorySessionClient,
  type MemorySession,
  type MemorySessionClient,
} from "./memorySessionClient";

// Test helpers: the demo fixture session (round 01 judged, round 02 ready) behind an in-memory server.

export const DEMO_SESSION_ID = asId<WorkspaceId>("demo");

/** The demo fixture, read fresh for every test. */
export function readDemoSession(): MemorySession {
  const root = join(import.meta.dirname, "../../../fixtures/demo-session");
  const read = <T,>(path: string): T => JSON.parse(readFileSync(join(root, path), "utf8")) as T;
  const rounds = readdirSync(join(root, "rounds"))
    .sort()
    .map((directory) => ({
      round: read<RoundRecord>(`rounds/${directory}/round.json`),
      judgments: read<JudgmentsRecord>(`rounds/${directory}/judgments.json`),
      variants: readdirSync(join(root, "rounds", directory, "variants"))
        .filter((name) => name.endsWith(".json"))
        .sort()
        .map((name) => read<VariantRecord>(`rounds/${directory}/variants/${name}`)),
    }));
  return {
    session: {
      session: DEMO_SESSION_ID,
      brief: read("brief.json"),
      references: read("references/references.json"),
      categories: null,
      issues: [],
    },
    rounds,
  };
}

/** Opened services over the demo session (or `edit`ed copy of it), with saves sent without delay. */
export async function openDemoServices(
  edit: (session: MemorySession) => void = () => undefined,
  storage: Pick<Storage, "getItem"> = memoryStorage(),
): Promise<{ services: StudioServices; client: MemorySessionClient }> {
  const session = readDemoSession();
  edit(session);
  const client = createMemorySessionClient([session]);
  const services = createStudioServices(client, DEMO_SESSION_ID, storage, 0);
  unwrap(await services.repository.refresh());
  client.subscribe(
    DEMO_SESSION_ID,
    () => void services.repository.refresh().then(() => services.revision.bump()),
  );
  return { services, client };
}

export function renderWithServices(services: StudioServices, screen: ReactElement) {
  return render(
    <StudioServicesTestProvider services={services}>
      <ThemeProvider>{screen}</ThemeProvider>
    </StudioServicesTestProvider>,
  );
}

export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`Expected ok but got ${result.error.code}: ${result.error.message}`);
  }
  return result.value;
}

export function memoryStorage(): {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
} {
  const values = new Map<string, string>();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}
