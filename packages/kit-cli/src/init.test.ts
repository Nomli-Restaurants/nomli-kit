import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runCli } from "./cli";
import { memoryIo, tempTree } from "./test-support";

const template = () =>
  tempTree({
    "package.json": "{}",
    "app/root.tsx": "export default 1;",
    "nomli.json": JSON.stringify({
      tenant: "sandbox",
      output: "build/client",
      notFound: "/404/index.html",
    }),
    "node_modules/x/index.js": "",
    _gitignore: "build/",
  });

describe("kit init", () => {
  test("init writes nomli.json for the tenant", async () => {
    const cwd = tempTree({});
    const { io } = memoryIo(cwd);
    const code = await runCli(["kit", "init", "my-site", "--tenant", "demo-cafe"], io, {
      templateDir: template(),
    });
    expect(code).toBe(0);
    const config = JSON.parse(readFileSync(join(cwd, "my-site/nomli.json"), "utf8"));
    expect(config).toEqual({
      tenant: "demo-cafe",
      output: "build/client",
      notFound: "/404/index.html",
    });
    expect(existsSync(join(cwd, "my-site/app/root.tsx"))).toBe(true);
    expect(existsSync(join(cwd, "my-site/node_modules"))).toBe(false);
  });

  test("init restores the gitignore the template ships under a packed name", async () => {
    const cwd = tempTree({});
    const { io } = memoryIo(cwd);
    await runCli(["kit", "init", "my-site", "--tenant", "demo-cafe"], io, {
      templateDir: template(),
    });
    expect(readFileSync(join(cwd, "my-site/.gitignore"), "utf8")).toBe("build/");
    expect(existsSync(join(cwd, "my-site/_gitignore"))).toBe(false);
  });

  test("init refuses a folder that is not empty", async () => {
    const cwd = tempTree({ "my-site/keep.txt": "mine" });
    const { io, text } = memoryIo(cwd);
    const args = ["kit", "init", "my-site", "--tenant", "demo-cafe"];
    expect(await runCli(args, io, { templateDir: template() })).toBe(1);
    expect(text()).toContain("not empty");
    expect(readFileSync(join(cwd, "my-site/keep.txt"), "utf8")).toBe("mine");
  });

  test("init refuses a bad slug and a missing tenant", async () => {
    const cwd = tempTree({});
    const { io } = memoryIo(cwd);
    expect(
      await runCli(["kit", "init", "s", "--tenant", "Bad/Slug"], io, { templateDir: template() }),
    ).toBe(1);
    expect(await runCli(["kit", "init", "s"], io, { templateDir: template() })).toBe(1);
    expect(existsSync(join(cwd, "s"))).toBe(false);
  });
});
