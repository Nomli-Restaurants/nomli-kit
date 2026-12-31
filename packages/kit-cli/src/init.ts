import { cp, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { TENANT_SLUG } from "./config";
import { CliError, EXIT, type Io } from "./io";
import { GITIGNORE_AS_PACKED } from "./template";
import { en } from "./strings";

export const DEFAULT_TEMPLATE_DIR = fileURLToPath(new URL("../template", import.meta.url));
const SKIPPED = new Set(["node_modules", "build", "dist", ".react-router"]);

export async function init(args: string[], io: Io, templateDir = DEFAULT_TEMPLATE_DIR) {
  const { values, positionals } = parseArgs({
    args,
    options: { tenant: { type: "string" } },
    strict: true,
    allowPositionals: true,
  });
  const [target, ...rest] = positionals;
  if (!target || rest.length > 0) throw new CliError(EXIT.problems, en.initDirRequired);
  if (!values.tenant) throw new CliError(EXIT.problems, en.initTenantRequired);
  if (!TENANT_SLUG.test(values.tenant)) {
    throw new CliError(EXIT.problems, en.initTenantInvalid(values.tenant));
  }
  const starter = await readFile(join(templateDir, "nomli.json"), "utf8").catch(() => null);
  if (starter === null) throw new CliError(EXIT.problems, en.initNoTemplate);
  const dest = resolve(io.cwd, target);
  const existing = await readdir(dest).catch(() => null);
  if (existing && existing.length > 0) throw new CliError(EXIT.problems, en.initNotEmpty(dest));

  await cp(templateDir, dest, {
    recursive: true,
    filter: (src) => !SKIPPED.has(basename(src)) && !basename(src).startsWith(".env"),
  });
  await rename(join(dest, GITIGNORE_AS_PACKED), join(dest, ".gitignore")).catch(() => {});
  const config = { ...JSON.parse(starter), tenant: values.tenant };
  await writeFile(join(dest, "nomli.json"), `${JSON.stringify(config, null, 2)}\n`);
  io.out(en.initDone(dest));
}
