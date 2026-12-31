import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { copyTemplate } from "./template";

const here = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const dest = here("../template");
const kit = (await Bun.file(here("../../kit/package.json")).json()) as { version: string };

await rm(dest, { recursive: true, force: true });
await copyTemplate(here("../../kit-starter"), dest, kit.version);
