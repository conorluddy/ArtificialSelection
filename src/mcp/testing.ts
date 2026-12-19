import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

// A scripted agent for tests: a real MCP client connected over stdio to the real server, started from source.

const REPOSITORY_ROOT = resolve(import.meta.dirname, "../..");

export interface ToolAnswer<T> {
  isError: boolean;
  /** The first content block, parsed: the data on success, `{ code, message, retryable }` on failure. */
  data: T;
  /** The second content block, when the tool returned guidance. */
  guidance: string | undefined;
}

export interface ScriptedAgent {
  client: Client;
  call: <T = Record<string, unknown>>(
    tool: string,
    input?: Record<string, unknown>,
  ) => Promise<ToolAnswer<T>>;
  close: () => Promise<void>;
}

/**
 * Starts the server the way a host does and connects to it. `root` omitted leaves the server to use its working
 * directory. `built` runs the packaged bin (dist/bin.js) instead of the source.
 */
export async function connectAgent(options: {
  root?: string;
  workingDirectory?: string;
  port?: number;
  built?: boolean;
}): Promise<ScriptedAgent> {
  const entry = options.built
    ? [resolve(REPOSITORY_ROOT, "dist/bin.js")]
    : [resolve(REPOSITORY_ROOT, "node_modules/tsx/dist/cli.mjs"), resolve(REPOSITORY_ROOT, "src/bin.ts")];
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [...entry, ...(options.root ? ["--root", options.root] : []), "--port", String(options.port ?? 0)],
    cwd: options.workingDirectory ?? REPOSITORY_ROOT,
    stderr: "ignore",
  });
  const client = new Client({ name: "scripted-agent", version: "0.0.0" });
  await client.connect(transport);
  return {
    client,
    call: async <T>(tool: string, input: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name: tool, arguments: input });
      const [first, second] = result.content;
      if (first?.type !== "text") {
        throw new Error(`${tool} returned no text content.`);
      }
      return {
        isError: result.isError === true,
        data: JSON.parse(first.text) as T,
        guidance: second?.type === "text" ? second.text : undefined,
      };
    },
    close: () => client.close(),
  };
}
