import { deploy } from "./deploy";
import { deployments } from "./deployments";
import { dev } from "./dev";
import { init } from "./init";
import { CliError, EXIT, type Io } from "./io";
import { themePull, themePush } from "./theme";
import { en } from "./strings";

export type CliOptions = { templateDir?: string };

const OPTION_NAME = /^Unknown option '(--?[a-z][a-z-]*)'/;
const COMMAND_NAME = /^[a-z][a-z-]{0,19}$/;

const unknownCommand = (name: string | undefined) =>
  new CliError(
    EXIT.problems,
    name && COMMAND_NAME.test(name) ? en.unknownCommand(name) : en.badArguments,
  );

/** parseArgs messages echo raw arguments, which may hold a pasted token: never print them. */
function argumentError(err: unknown, group?: string): CliError | null {
  const theme = group === "theme";
  const code = (err as { code?: unknown }).code;
  if (typeof code !== "string" || !code.startsWith("ERR_PARSE_ARGS_")) return null;
  const name = OPTION_NAME.exec((err as Error).message)?.[1];
  if (name === "--token") return new CliError(EXIT.problems, en.tokenFlag);
  if (!name) return new CliError(EXIT.problems, theme ? en.badThemeArguments : en.badArguments);
  return new CliError(EXIT.problems, (theme ? en.unknownThemeOption : en.unknownOption)(name));
}

async function dispatch(command: string, args: string[], io: Io, opts: CliOptions) {
  switch (command) {
    case "init":
      await init(args, io, opts.templateDir);
      return EXIT.ok;
    case "dev":
      return dev(args, io);
    case "deploy":
      await deploy(args, io);
      return EXIT.ok;
    case "deployments":
      await deployments(args, io);
      return EXIT.ok;
    case "help":
    case "--help":
    case undefined:
      io.out(en.usage);
      return EXIT.ok;
    default:
      throw unknownCommand(command);
  }
}

async function dispatchTheme(command: string, args: string[], io: Io) {
  switch (command) {
    case "push":
      await themePush(args, io);
      return EXIT.ok;
    case "pull":
      await themePull(args, io);
      return EXIT.ok;
    case "help":
    case "--help":
      io.out(en.themeUsage);
      return EXIT.ok;
    default:
      throw new CliError(
        EXIT.problems,
        COMMAND_NAME.test(command) ? en.unknownThemeCommand(command) : en.badThemeArguments,
      );
  }
}

export async function runCli(argv: string[], io: Io, opts: CliOptions = {}): Promise<number> {
  const [group, command, ...args] = argv;
  try {
    if (group === "theme") return await dispatchTheme(command ?? "help", args, io);
    if (group !== "kit") throw unknownCommand(group);
    return await dispatch(command ?? "help", args, io, opts);
  } catch (err) {
    const known = err instanceof CliError ? err : argumentError(err, group);
    if (!known) throw err;
    io.err(known.message);
    for (const line of known.lines) io.err(line);
    return known.exitCode;
  }
}
