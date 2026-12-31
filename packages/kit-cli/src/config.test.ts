import { describe, expect, test } from "bun:test";
import { DEFAULT_DEPLOY_API, readConfig, resolveDeployApi } from "./config";
import { tempTree } from "./test-support";

describe("resolveDeployApi", () => {
  test("defaults to the production api", () => {
    expect(resolveDeployApi(undefined, {})).toBe(DEFAULT_DEPLOY_API);
    expect(DEFAULT_DEPLOY_API).toBe("https://api.nomli.co");
  });

  test("the flag wins over the environment", () => {
    const env = { NOMLI_DEPLOY_API: "https://env.example.test" };
    expect(resolveDeployApi("https://flag.example.test/", env)).toBe("https://flag.example.test");
    expect(resolveDeployApi(undefined, env)).toBe("https://env.example.test");
  });

  test("an empty environment value falls back to the default", () => {
    expect(resolveDeployApi(undefined, { NOMLI_DEPLOY_API: "" })).toBe(DEFAULT_DEPLOY_API);
  });

  test("http is allowed only on localhost", () => {
    expect(resolveDeployApi("http://localhost:3000", {})).toBe("http://localhost:3000");
    expect(resolveDeployApi("http://api.localhost:10195", {})).toBe("http://api.localhost:10195");
    for (const url of ["http://api.nomli.co", "http://localhost.evil.test", "http://192.0.2.1"]) {
      expect(() => resolveDeployApi(url, {})).toThrow("Refusing");
    }
  });

  test("credentials, queries and other schemes are refused", () => {
    for (const url of [
      "https://u:p@localhost",
      "https://api.nomli.co/?x=1",
      "ftp://a.test",
      "nope",
    ]) {
      expect(() => resolveDeployApi(url, {})).toThrow();
    }
  });
});

describe("readConfig", () => {
  test("fills the defaults", async () => {
    const root = tempTree({ "nomli.json": JSON.stringify({ tenant: "demo-cafe" }) });
    const config = await readConfig(root);
    expect(config.tenant).toBe("demo-cafe");
    expect(config.output).toBe("build/client");
    expect(config.immutablePrefixes).toEqual(["/assets/"]);
    expect(config.claims).toEqual([]);
  });

  test("refuses unknown keys and a bad slug", async () => {
    const extra = tempTree({
      "nomli.json": JSON.stringify({ tenant: "a", deployApi: "https://x.test" }),
    });
    await expect(readConfig(extra)).rejects.toThrow("nomli.json is invalid");
    const slug = tempTree({ "nomli.json": JSON.stringify({ tenant: "../x" }) });
    await expect(readConfig(slug)).rejects.toThrow("nomli.json is invalid");
  });

  test("a missing nomli.json says how to create one", async () => {
    await expect(readConfig(tempTree({}))).rejects.toThrow("nomli kit init");
  });
});
