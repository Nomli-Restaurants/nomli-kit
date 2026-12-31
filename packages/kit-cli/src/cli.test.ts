import { describe, expect, test } from "bun:test";
import { runCli } from "./cli";
import { memoryIo, TOKEN, tempTree } from "./test-support";

describe("runCli", () => {
  test("help prints the kit usage", async () => {
    const { io, text } = memoryIo(tempTree({}));
    expect(await runCli(["kit", "help"], io)).toBe(0);
    expect(text()).toContain("nomli kit <command>");
  });

  test("an unknown command exits 1", async () => {
    const { io } = memoryIo(tempTree({}));
    expect(await runCli(["kit", "launch"], io)).toBe(1);
    expect(await runCli(["deploy"], io)).toBe(1);
  });

  test("a token passed as an argument is never echoed", async () => {
    const root = tempTree({ "nomli.json": JSON.stringify({ tenant: "demo-cafe" }) });
    for (const args of [[TOKEN], [`--token=${TOKEN}`], ["--dir", "x", TOKEN]]) {
      const { io, text } = memoryIo(root, {});
      expect(await runCli(["kit", "deploy", ...args], io)).toBe(1);
      expect(text()).not.toContain(TOKEN);
    }
    const { io, text } = memoryIo(root, {});
    expect(await runCli(["kit", TOKEN], io)).toBe(1);
    expect(await runCli([TOKEN], io)).toBe(1);
    expect(text()).toContain("Unexpected arguments");
    expect(text()).not.toContain(TOKEN.slice(9, 20));
  });

  test("a token pasted into another argument is never echoed", async () => {
    const root = tempTree({ "nomli.json": JSON.stringify({ tenant: "demo-cafe" }) });
    const env = { NOMLI_DEPLOY_TOKEN: TOKEN, NOMLI_DEPLOY_API: "http://localhost:9" };
    for (const args of [
      ["deploy", "--dir", TOKEN],
      ["init", "s", "--tenant", TOKEN],
      ["init", TOKEN, "--tenant", "demo-cafe"],
    ]) {
      const { io, text } = memoryIo(root, env);
      await runCli(["kit", ...args], io, { templateDir: tempTree({ "nomli.json": "{}" }) });
      expect(text()).toContain("(hidden)");
      expect(text()).not.toContain(TOKEN.slice(9, 20));
    }
  });
});
