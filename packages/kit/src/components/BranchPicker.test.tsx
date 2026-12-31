import { afterEach, describe, expect, test } from "bun:test";
import { fireEvent } from "@testing-library/react";
import { memoryStorage } from "../store.ts";
import { BRANCH_A, BRANCH_B, branch, fakeApi, renderIn, waitFor } from "../test-helpers.tsx";
import { BranchPicker } from "./BranchPicker.tsx";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const install = () =>
  fakeApi({
    branches: () => ({
      body: {
        branches: [
          { ...branch(BRANCH_A), name: "Alpha" },
          { ...branch(BRANCH_B), name: "Beta", isOpenNow: false },
        ],
      },
    }),
  }).install();

describe("BranchPicker", () => {
  test("BranchPicker marks the selected branch", async () => {
    install();
    const storage = memoryStorage();
    storage.setItem("nomli-kit:demo:branch", JSON.stringify(BRANCH_B));
    const { getByRole, queryByRole } = renderIn(<BranchPicker />, { storage: storage as Storage });
    await waitFor(
      () => (queryByRole("radio", { name: /Beta/ }) as HTMLInputElement | null)?.checked,
    );
    expect((getByRole("radio", { name: /Alpha/ }) as HTMLInputElement).checked).toBe(false);
  });

  test("with no stored choice the first branch is marked", async () => {
    install();
    const { queryByRole } = renderIn(<BranchPicker />);
    await waitFor(
      () => (queryByRole("radio", { name: /Alpha/ }) as HTMLInputElement | null)?.checked,
    );
  });

  test("each branch says whether it is open now", async () => {
    install();
    const { container } = renderIn(<BranchPicker />);
    await waitFor(() => container.querySelector('[data-nomli-part="branch-status"]'));
    const states = [...container.querySelectorAll('[data-nomli-part="branch-status"]')].map((e) =>
      e.getAttribute("data-open"),
    );
    expect(states).toEqual(["true", "false"]);
  });

  test("choosing a branch stores it for the tenant", async () => {
    install();
    const { getByRole, queryByRole, storage } = renderIn(<BranchPicker />);
    await waitFor(() => queryByRole("radio", { name: /Beta/ }));
    fireEvent.click(getByRole("radio", { name: /Beta/ }));
    expect(storage.getItem("nomli-kit:demo:branch")).toBe(JSON.stringify(BRANCH_B));
  });
});
