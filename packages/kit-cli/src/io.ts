import { spawn } from "node:child_process";

export const EXIT = { ok: 0, problems: 1, auth: 2, network: 3 } as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

export class CliError extends Error {
  constructor(
    readonly exitCode: ExitCode,
    message: string,
    readonly lines: readonly string[] = [],
  ) {
    super(message);
  }
}

export type Env = Readonly<Record<string, string | undefined>>;

export type RunOptions = { cwd: string; env: Env };

export type Io = {
  cwd: string;
  env: Env;
  out(line: string): void;
  err(line: string): void;
  run(cmd: string, args: readonly string[], opts: RunOptions): Promise<number>;
};

export const DEPLOY_TOKEN_ENV = "NOMLI_DEPLOY_TOKEN";

/** Child processes run site code, which never needs the deploy token. */
export function childEnv(env: Env, extra: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env))
    if (v !== undefined && k !== DEPLOY_TOKEN_ENV) out[k] = v;
  return { ...out, ...extra };
}

/** npm, npx and bunx are .cmd shims on Windows, which spawn runs only through a shell. */
export const spawnOptions = (platform: string) => ({ shell: platform === "win32" });

export function runInherit(cmd: string, args: readonly string[], opts: RunOptions) {
  return new Promise<number>((resolve) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: { ...opts.env },
      stdio: "inherit",
      ...spawnOptions(process.platform),
    });
    child.on("error", () => resolve(127));
    child.on("exit", (code, signal) => resolve(code ?? (signal ? 128 : 1)));
  });
}

export function nodeIo(): Io {
  return {
    cwd: process.cwd(),
    env: process.env,
    out: (line) => process.stdout.write(`${line}\n`),
    err: (line) => process.stderr.write(`${line}\n`),
    run: runInherit,
  };
}

export const onBun = typeof process.versions["bun"] === "string";
