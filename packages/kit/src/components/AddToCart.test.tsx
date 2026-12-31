import { afterEach, describe, expect, test } from "bun:test";
import { fireEvent } from "@testing-library/react";
import {
  BRANCH_A,
  branch,
  cartKey,
  fakeApi,
  fullItem,
  ITEM_ID,
  MOD_A,
  one,
  renderIn,
  sizeGroup,
  summary,
  waitFor,
} from "../test-helpers.tsx";
import { AddToCart } from "./AddToCart.tsx";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const cartLines = (storage: Storage) =>
  (JSON.parse(storage.getItem(cartKey) ?? '{"lines":[]}') as { lines: unknown[] }).lines;

const install = (item: unknown) =>
  fakeApi({
    branches: () => ({ body: { branches: [branch(BRANCH_A)] } }),
    [`items/${ITEM_ID}`]: () => ({ body: item }),
    "cart/quote": () => ({ status: 500, body: {} }),
  }).install();

describe("AddToCart", () => {
  test("a plain item is added with ids and a quantity only", () => {
    install(fullItem());
    const { container, storage } = renderIn(<AddToCart item={summary() as never} />);
    fireEvent.click(one(container, "button"));
    expect(cartLines(storage)).toEqual([{ itemId: ITEM_ID, qty: 1, modifierIds: [] }]);
  });

  test("AddToCart opens modifier choice for an item with required groups", async () => {
    install(fullItem({ hasModifiers: true, modifierGroups: [sizeGroup] }));
    const { container, getByRole, storage } = renderIn(
      <AddToCart item={summary({ hasModifiers: true }) as never} />,
    );
    fireEvent.click(one(container, '[data-nomli-part="add-to-cart"]'));
    expect(cartLines(storage)).toEqual([]);
    const dialog = await waitFor(() =>
      container.querySelector('[data-nomli-part="confirm"]')?.closest('[role="dialog"]'),
    );
    const confirm = dialog.querySelector<HTMLButtonElement>('[data-nomli-part="confirm"]');
    expect(confirm?.disabled).toBe(true);
    fireEvent.click(getByRole("radio", { name: /Large/ }));
    expect(confirm?.disabled).toBe(false);
    fireEvent.click(confirm as HTMLElement);
    expect(cartLines(storage)).toEqual([{ itemId: ITEM_ID, qty: 1, modifierIds: [MOD_A] }]);
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(0);
  });

  test("cancelling the modifier choice adds nothing", async () => {
    install(fullItem({ hasModifiers: true, modifierGroups: [sizeGroup] }));
    const { container, storage } = renderIn(
      <AddToCart item={summary({ hasModifiers: true }) as never} />,
    );
    fireEvent.click(one(container, '[data-nomli-part="add-to-cart"]'));
    const dialog = await waitFor(() =>
      container.querySelector('[data-nomli-part="confirm"]')?.closest('[role="dialog"]'),
    );
    fireEvent.click(one(dialog, '[data-nomli-part="cancel"]'));
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(0);
    expect(cartLines(storage)).toEqual([]);
  });

  test("the dialog is named for the item and required groups say so", async () => {
    install(fullItem({ hasModifiers: true, modifierGroups: [sizeGroup] }));
    const { container, getByRole } = renderIn(
      <AddToCart item={summary({ hasModifiers: true }) as never} />,
    );
    fireEvent.click(one(container, '[data-nomli-part="add-to-cart"]'));
    await waitFor(() => container.querySelector('[data-nomli-part="confirm"]'));
    expect(getByRole("dialog", { name: /Zinger/ })).not.toBeNull();
    expect(container.querySelector("legend")?.textContent).toContain("Required");
  });

  test("a default option is preselected", async () => {
    const group = {
      ...sizeGroup,
      options: sizeGroup.options.map((o, i) => ({ ...o, isDefault: i === 1 })),
    };
    install(fullItem({ hasModifiers: true, modifierGroups: [group] }));
    const { container, storage } = renderIn(
      <AddToCart item={summary({ hasModifiers: true }) as never} />,
    );
    fireEvent.click(one(container, '[data-nomli-part="add-to-cart"]'));
    const dialog = await waitFor(() =>
      container.querySelector('[data-nomli-part="confirm"]')?.closest('[role="dialog"]'),
    );
    const confirm = dialog.querySelector<HTMLButtonElement>('[data-nomli-part="confirm"]');
    expect(confirm?.disabled).toBe(false);
    fireEvent.click(confirm as HTMLElement);
    expect(cartLines(storage)).toEqual([
      { itemId: ITEM_ID, qty: 1, modifierIds: ["66666666-6666-4666-8666-666666666666"] },
    ]);
  });

  test("an optional single group can be cleared by choosing the option again", async () => {
    install(fullItem({ hasModifiers: true, modifierGroups: [{ ...sizeGroup, minSelect: 0 }] }));
    const { container, getByRole, storage } = renderIn(
      <AddToCart item={summary({ hasModifiers: true }) as never} />,
    );
    fireEvent.click(one(container, '[data-nomli-part="add-to-cart"]'));
    const dialog = await waitFor(() =>
      container.querySelector('[data-nomli-part="confirm"]')?.closest('[role="dialog"]'),
    );
    fireEvent.click(getByRole("radio", { name: /Large/ }));
    fireEvent.click(getByRole("radio", { name: /Large/ }));
    fireEvent.click(one(dialog, '[data-nomli-part="confirm"]'));
    expect(cartLines(storage)).toEqual([{ itemId: ITEM_ID, qty: 1, modifierIds: [] }]);
  });

  test("the chooser is a modal dialog labelled by its heading", async () => {
    install(fullItem({ hasModifiers: true, modifierGroups: [sizeGroup] }));
    const { container } = renderIn(<AddToCart item={summary({ hasModifiers: true }) as never} />);
    fireEvent.click(one(container, '[data-nomli-part="add-to-cart"]'));
    const dialog = one(container, '[role="dialog"]');
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const heading = container.querySelector(
      `#${CSS.escape(dialog.getAttribute("aria-labelledby") ?? "x")}`,
    );
    expect(heading?.textContent).toContain("Zinger");
  });

  test("focus moves into the chooser and returns to the trigger when it closes", async () => {
    install(fullItem({ hasModifiers: true, modifierGroups: [sizeGroup] }));
    const { container } = renderIn(<AddToCart item={summary({ hasModifiers: true }) as never} />);
    const trigger = one(container, '[data-nomli-part="add-to-cart"]');
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = one(container, '[role="dialog"]');
    expect(document.activeElement).toBe(dialog);
    fireEvent.click(await waitFor(() => container.querySelector('[data-nomli-part="cancel"]')));
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(0);
    expect(document.activeElement).toBe(trigger);
  });

  test("Escape closes the chooser without adding", async () => {
    install(fullItem({ hasModifiers: true, modifierGroups: [sizeGroup] }));
    const { container, storage } = renderIn(
      <AddToCart item={summary({ hasModifiers: true }) as never} />,
    );
    fireEvent.click(one(container, '[data-nomli-part="add-to-cart"]'));
    const dialog = one(container, '[role="dialog"]');
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(0);
    expect(cartLines(storage)).toEqual([]);
  });

  test("a loading chooser can be cancelled", () => {
    fakeApi({
      branches: () => ({ body: { branches: [branch(BRANCH_A)] } }),
      [`items/${ITEM_ID}`]: () => new Promise(() => {}) as never,
    }).install();
    const { container } = renderIn(<AddToCart item={summary({ hasModifiers: true }) as never} />);
    fireEvent.click(one(container, '[data-nomli-part="add-to-cart"]'));
    fireEvent.click(one(container, '[data-nomli-part="cancel"]'));
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(0);
  });

  test("a failed chooser can be cancelled", async () => {
    fakeApi({
      branches: () => ({ body: { branches: [branch(BRANCH_A)] } }),
      [`items/${ITEM_ID}`]: () => ({ status: 500, body: { code: "x", title: "boom" } }),
    }).install();
    const { container } = renderIn(<AddToCart item={summary({ hasModifiers: true }) as never} />);
    fireEvent.click(one(container, '[data-nomli-part="add-to-cart"]'));
    await waitFor(() => container.querySelector('[role="alert"]'));
    fireEvent.click(one(container, '[data-nomli-part="cancel"]'));
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(0);
  });

  test("two choosers never share a radio name", async () => {
    const otherId = "99999999-9999-4999-8999-999999999999";
    const full = fullItem({ hasModifiers: true, modifierGroups: [sizeGroup] });
    fakeApi({
      branches: () => ({ body: { branches: [branch(BRANCH_A)] } }),
      [`items/${ITEM_ID}`]: () => ({ body: full }),
      [`items/${otherId}`]: () => ({ body: { ...full, id: otherId } }),
    }).install();
    const other = { ...summary({ hasModifiers: true }), id: otherId };
    const { container } = renderIn(
      <>
        <AddToCart item={summary({ hasModifiers: true }) as never} />
        <AddToCart item={other as never} />
      </>,
    );
    for (const b of container.querySelectorAll('[data-nomli-part="add-to-cart"]')) {
      fireEvent.click(b);
    }
    await waitFor(() => container.querySelector('input[type="radio"]'));
    const names = new Set(
      [...container.querySelectorAll('input[type="radio"]')].map((i) => i.getAttribute("name")),
    );
    expect(names.size).toBe(2);
  });

  test("a multi group stops at its maximum", async () => {
    const group = {
      ...sizeGroup,
      selection: "multi",
      minSelect: 0,
      maxSelect: 1,
    };
    install(fullItem({ hasModifiers: true, modifierGroups: [group] }));
    const { container, getByRole } = renderIn(
      <AddToCart item={summary({ hasModifiers: true }) as never} />,
    );
    fireEvent.click(one(container, '[data-nomli-part="add-to-cart"]'));
    await waitFor(() => container.querySelector('[data-nomli-part="confirm"]'));
    fireEvent.click(getByRole("checkbox", { name: /Large/ }));
    expect((getByRole("checkbox", { name: /Small/ }) as HTMLInputElement).disabled).toBe(true);
  });

  test("an unavailable item cannot be added", () => {
    install(fullItem());
    const { container, storage } = renderIn(
      <AddToCart item={fullItem({ available: false }) as never} />,
    );
    const button = container.querySelector<HTMLButtonElement>("button");
    expect(button?.disabled).toBe(true);
    fireEvent.click(button as HTMLElement);
    expect(cartLines(storage)).toEqual([]);
  });

  test("an item that turns out unavailable in the chooser cannot be confirmed", async () => {
    install(fullItem({ available: false, hasModifiers: true, modifierGroups: [sizeGroup] }));
    const { container, getByRole, storage } = renderIn(
      <AddToCart item={summary({ hasModifiers: true }) as never} />,
    );
    fireEvent.click(one(container, '[data-nomli-part="add-to-cart"]'));
    const dialog = await waitFor(() =>
      container.querySelector('[data-nomli-part="confirm"]')?.closest('[role="dialog"]'),
    );
    fireEvent.click(getByRole("radio", { name: /Large/ }));
    const confirm = dialog.querySelector<HTMLButtonElement>('[data-nomli-part="confirm"]');
    expect(confirm?.disabled).toBe(true);
    fireEvent.click(confirm as HTMLElement);
    expect(cartLines(storage)).toEqual([]);
  });
});
