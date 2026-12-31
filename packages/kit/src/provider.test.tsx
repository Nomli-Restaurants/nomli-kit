import { describe, expect, spyOn, test } from "bun:test";
import { NomliProvider } from "./provider.tsx";
import { useShop } from "./hooks.ts";
import { KEY, render } from "./test-helpers.tsx";

describe("NomliProvider", () => {
  test("the provider refuses a key outside the publishable pattern", () => {
    const quiet = spyOn(console, "error").mockImplementation(() => {});
    for (const key of ["", "nomli_pk_short", KEY.replace("nomli_pk_", "nomli_sk_"), `${KEY}x`]) {
      expect(() =>
        render(
          <NomliProvider publishableKey={key} tenant="demo">
            <i />
          </NomliProvider>,
        ),
      ).toThrow();
    }
    quiet.mockRestore();
  });

  test("a hook outside the provider names the fix", () => {
    const quiet = spyOn(console, "error").mockImplementation(() => {});
    const Bare = () => {
      useShop();
      return null;
    };
    expect(() => render(<Bare />)).toThrow(/NomliProvider/);
    quiet.mockRestore();
  });
});
