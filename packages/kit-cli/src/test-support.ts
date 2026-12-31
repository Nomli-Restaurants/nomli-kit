import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Env, Io, RunOptions } from "./io";

export const TOKEN = `nomli_dt_${"A1b2C3d4E5".repeat(4)}`;

export type Seen = { method: string; path: string; auth: string | null; body: Uint8Array };

type Handler = (req: Request, seen: Seen) => Response | Promise<Response>;

export function fakeApi(handler: Handler) {
  const seen: Seen[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      const url = new URL(req.url);
      const entry: Seen = {
        method: req.method,
        path: url.pathname + url.search,
        auth: req.headers.get("authorization"),
        body: new Uint8Array(await req.arrayBuffer()),
      };
      seen.push(entry);
      return handler(req, entry);
    },
  });
  return { url: `http://localhost:${server.port}`, seen, stop: () => server.stop(true) };
}

export function problem(status: number, code: string, context: object = {}) {
  return Response.json(
    { code, status, context },
    { status, headers: { "content-type": "application/problem+json" } },
  );
}

export function memoryIo(cwd: string, env: Env = {}) {
  const lines: string[] = [];
  const runs: { cmd: string; args: readonly string[]; opts: RunOptions }[] = [];
  const io: Io = {
    cwd,
    env,
    out: (line) => lines.push(line),
    err: (line) => lines.push(line),
    run: async (cmd, args, opts) => {
      runs.push({ cmd, args, opts });
      return 0;
    },
  };
  return { io, lines, runs, text: () => lines.join("\n") };
}

export function tempTree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "kit-cli-"));
  for (const [path, body] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, body);
  }
  return root;
}
