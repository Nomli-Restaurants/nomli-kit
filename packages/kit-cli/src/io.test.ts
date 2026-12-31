import { describe, expect, test } from "bun:test";
import { spawnOptions } from "./io";

describe("spawnOptions", () => {
  test("windows runs npm and bun shims through a shell", () => {
    expect(spawnOptions("win32").shell).toBe(true);
    expect(spawnOptions("darwin").shell).toBe(false);
  });
});
