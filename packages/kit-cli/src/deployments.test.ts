import { afterEach, describe, expect, test } from "bun:test";
import { runCli } from "./cli";
import { fakeApi, memoryIo, problem, TOKEN, tempTree } from "./test-support";

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});
const root = () => tempTree({ "nomli.json": JSON.stringify({ tenant: "demo-cafe" }) });

describe("kit deployments", () => {
  test("lists the deployments the api returns", async () => {
    const api = fakeApi(() =>
      Response.json({
        deployments: [
          {
            id: "d1",
            status: "ready",
            fileCount: 3,
            totalBytes: 120,
            createdAt: "2026-12-07T10:00:00Z",
            createdBy: "u",
          },
        ],
      }),
    );
    stops.push(api.stop);
    const { io, text } = memoryIo(root(), { NOMLI_DEPLOY_TOKEN: TOKEN });
    expect(await runCli(["kit", "deployments", "--api", api.url], io)).toBe(0);
    expect(api.seen[0]?.path).toBe("/site-deploy/v1/tenants/demo-cafe/deployments");
    expect(api.seen[0]?.auth).toBe(`Bearer ${TOKEN}`);
    expect(text()).toContain("d1");
    expect(text()).toContain("ready");
  });

  test("a 401 exits 2 without the token", async () => {
    const api = fakeApi(() => problem(401, "site_deploy.token_invalid"));
    stops.push(api.stop);
    const { io, text } = memoryIo(root(), { NOMLI_DEPLOY_TOKEN: TOKEN });
    expect(await runCli(["kit", "deployments", "--api", api.url], io)).toBe(2);
    expect(text()).not.toContain(TOKEN);
  });

  test("a malformed deployment row exits 3", async () => {
    const api = fakeApi(() => Response.json({ deployments: [{ id: "d1" }] }));
    stops.push(api.stop);
    const { io } = memoryIo(root(), { NOMLI_DEPLOY_TOKEN: TOKEN });
    const code = await runCli(["kit", "deployments", "--api", api.url], io).catch(() => "threw");
    expect(code).toBe(3);
  });
});
