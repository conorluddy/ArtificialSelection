import { type ChildProcess, spawn } from "node:child_process";
import { request as httpRequest } from "node:http";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import type { Plugin } from "vite";

// `pnpm dev` without the MCP server: /__selection requests go to scripts/demoSessionServer.ts, the same session
// endpoints the real server serves, over a temporary copy of the demo fixture (open /?demo). It runs as its own
// Node process because the server code is TypeScript that the Vite config loader does not compile.

// === PUBLIC API ===

export function devSessionServer(): Plugin {
  let child: ChildProcess | undefined;
  return {
    name: "artificialselection-dev-session-server",
    // Vitest also runs a Vite server; its tests use the in-memory session client instead.
    apply: (_config, { command }) => command === "serve" && !process.env.VITEST,
    configureServer(server) {
      const tsxCli = createRequire(resolve(import.meta.dirname, "../package.json")).resolve("tsx/cli");
      child = spawn(
        process.execPath,
        [tsxCli, resolve(import.meta.dirname, "../scripts/demoSessionServer.ts")],
        {
          stdio: ["ignore", "pipe", "inherit"],
        },
      );
      const started = new Promise<number>((resolvePort, reject) => {
        child?.stdout?.once("data", (chunk: Buffer) => {
          const { port, rootDirectory } = JSON.parse(chunk.toString()) as {
            port: number;
            rootDirectory: string;
          };
          server.config.logger.info(`  sessions: ${rootDirectory} (open /?demo)`);
          resolvePort(port);
        });
        child?.once("exit", (code) => reject(new Error(`The demo session server exited with ${code}.`)));
      });
      server.httpServer?.once("close", () => child?.kill());
      server.middlewares.use((request, response, next) => {
        if (!request.url?.startsWith("/__selection/")) {
          next();
          return;
        }
        void started.then(
          (port) => {
            const upstream = httpRequest(
              {
                host: "127.0.0.1",
                port,
                path: request.url,
                method: request.method,
                headers: request.headers,
              },
              (answer) => {
                response.writeHead(answer.statusCode ?? 502, answer.headers);
                answer.pipe(response);
              },
            );
            upstream.on("error", (error) => next(error));
            request.pipe(upstream);
          },
          (error: unknown) => next(error),
        );
      });
    },
  };
}
