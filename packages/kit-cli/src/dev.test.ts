import { describe, expect, test } from "bun:test";
import { runCli } from "./cli";
import { memoryIo, TOKEN, tempTree } from "./test-support";

describe("kit dev", () => {
  test("dev passes the key and api base to react-router dev", async () => {
    const root = tempTree({
      "nomli.json": JSON.stringify({
        tenant: "demo-cafe",
        apiBase: "http://api.localhost:10195",
      }),
    });
    const env = { NOMLI_PUBLISHABLE_KEY: "pk_test", NOMLI_DEPLOY_TOKEN: TOKEN, PATH: "/bin" };
    const { io, runs, text } = memoryIo(root, env);
    expect(await runCli(["kit", "dev"], io)).toBe(0);
    expect(runs[0]?.args.slice(-2)).toEqual(["react-router", "dev"]);
    expect(runs[0]?.opts.cwd).toBe(root);
    expect(runs[0]?.opts.env["VITE_NOMLI_KEY"]).toBe("pk_test");
    expect(runs[0]?.opts.env["VITE_NOMLI_API"]).toBe("http://api.localhost:10195");
    expect(runs[0]?.opts.env["PATH"]).toBe("/bin");
    expect(Object.values(runs[0]?.opts.env ?? {})).not.toContain(TOKEN);
    expect(text()).toContain("sandbox tenants");
  });

  test("dev without a publishable key says where to get one", async () => {
    const root = tempTree({ "nomli.json": JSON.stringify({ tenant: "demo-cafe" }) });
    const { io, runs, text } = memoryIo(root, {});
    expect(await runCli(["kit", "dev"], io)).toBe(1);
    expect(runs).toHaveLength(0);
    expect(text()).toContain("NOMLI_PUBLISHABLE_KEY");
  });
});
