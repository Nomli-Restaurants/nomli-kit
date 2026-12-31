import { parseArgs } from "node:util";
import { readConfig } from "./config";
import { CliError, childEnv, EXIT, type Io, onBun } from "./io";
import { en } from "./strings";

export async function dev(args: string[], io: Io): Promise<number> {
  parseArgs({ args, options: {}, strict: true, allowPositionals: false });
  const config = await readConfig(io.cwd);
  const key = io.env["NOMLI_PUBLISHABLE_KEY"];
  if (!key) throw new CliError(EXIT.problems, en.devKeyMissing);
  const extra: Record<string, string> = { VITE_NOMLI_KEY: key };
  if (config.apiBase) extra["VITE_NOMLI_API"] = config.apiBase;
  io.out(en.devSandboxOnly);
  const runner = onBun ? "bunx" : "npx";
  return io.run(runner, ["react-router", "dev"], { cwd: io.cwd, env: childEnv(io.env, extra) });
}
