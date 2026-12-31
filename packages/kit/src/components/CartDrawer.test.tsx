import { afterEach, describe, expect, test } from "bun:test";
import { fireEvent } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { renderToString } from "react-dom/server";
import { memoryStorage } from "../store.ts";
import {
  BRANCH_A,
  branch,
  cartKey,
  fakeApi,
  ITEM_ID,
  money,
  one,
  quoteBody,
  renderIn,
  sleep,
  waitFor,
} from "../test-helpers.tsx";
import { CartDrawer } from "./CartDrawer.tsx";
import { Dialog } from "./Dialog.tsx";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const stored = (lines: unknown[]) => {
  const storage = memoryStorage();
  storage.setItem(cartKey, JSON.stringify({ lines, fulfillment: "pickup" }));
  return storage as Storage;
};
const line = { itemId: ITEM_ID, qty: 2, modifierIds: [] };
const quotedLine = {
  itemId: ITEM_ID,
  name: "Zinger",
  qty: 2,
  unitPrice: money(45000),
  modifiers: [],
  lineTotal: money(90000),
  imageUrl: null,
};

const install = (quote: Record<string, unknown>) => {
  const api = fakeApi({
    branches: () => ({ body: { branches: [branch(BRANCH_A)] } }),
    "cart/quote": () => ({ body: quoteBody(quote) }),
  });
  api.install();
  return api;
};

describe("CartDrawer", () => {
  test("CartDrawer shows the quote totals", async () => {
    install({
      lines: [quotedLine],
      subtotal: { ...money(90000), formatted: "SUB 900" },
      tax: { ...money(0), formatted: "TAX 0" },
      total: { ...money(90000), formatted: "TOT 900" },
    });
    const { container } = renderIn(<CartDrawer open />, { storage: stored([line]) });
    await waitFor(() => container.textContent?.includes("TOT 900"));
    expect(container.textContent).toContain("Zinger");
    expect(container.textContent).toContain("SUB 900");
    expect(container.textContent).toContain("TAX 0");
  });

  test("a closed drawer renders nothing", () => {
    install({});
    const { container } = renderIn(<CartDrawer open={false} />, { storage: stored([line]) });
    expect(container.querySelectorAll("dialog").length).toBe(0);
  });

  test("an empty cart says so", () => {
    install({});
    const { container } = renderIn(<CartDrawer open />);
    expect(container.querySelectorAll('[data-nomli-part="cart-empty"]').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('[data-nomli-part="checkout"]').length).toBe(0);
  });

  test("a refused line is shown with its code and the priced line keeps its own row", async () => {
    const other = "77777777-7777-4777-8777-777777777777";
    install({
      lines: [{ ...quotedLine, itemId: other, name: "Other" }],
      refused: [{ index: 0, itemId: ITEM_ID, code: "ordering.item_unavailable" }],
    });
    const { container } = renderIn(<CartDrawer open />, {
      storage: stored([line, { itemId: other, qty: 1, modifierIds: [] }]),
    });
    const refused = await waitFor(() =>
      container.querySelector('[data-nomli-part="cart-refused"]'),
    );
    expect(refused.textContent).toBe("This item is sold out right now.");
    expect(refused.textContent).not.toContain("ordering.");
    expect(refused.getAttribute("data-code")).toBe("ordering.item_unavailable");
    const rows = container.querySelectorAll('[data-nomli-part="cart-line"]');
    expect(rows.length).toBe(2);
    expect(rows[1]?.textContent).toContain("Other");
    expect(rows[0]?.textContent).not.toContain("Other");
  });

  test("an unknown refusal code falls back to a generic message", async () => {
    install({
      lines: [],
      refused: [{ index: 0, itemId: ITEM_ID, code: "ordering.something_new" }],
    });
    const { container } = renderIn(<CartDrawer open />, { storage: stored([line]) });
    const refused = await waitFor(() =>
      container.querySelector('[data-nomli-part="cart-refused"]'),
    );
    expect(refused.textContent).toBe("This item cannot be ordered.");
    expect(refused.getAttribute("data-code")).toBe("ordering.something_new");
  });

  test("a code named like an object member is not a known refusal", async () => {
    install({ lines: [], refused: [{ index: 0, itemId: ITEM_ID, code: "constructor" }] });
    const { container } = renderIn(<CartDrawer open />, { storage: stored([line]) });
    const refused = await waitFor(() =>
      container.querySelector('[data-nomli-part="cart-refused"]'),
    );
    expect(refused.textContent).toBe("This item cannot be ordered.");
  });

  test("the drawer is a modal dialog labelled by its heading", () => {
    install({});
    const { container } = renderIn(<CartDrawer open />);
    const dialog = one(container, "dialog");
    const id = dialog.getAttribute("aria-labelledby") ?? "x";
    expect(container.querySelector(`#${CSS.escape(id)}`)?.textContent).toBe("Your cart");
  });

  test("focus moves into the drawer and returns to the trigger on close", () => {
    install({});
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" data-t onClick={() => setOpen(true)}>
            open
          </button>
          <CartDrawer open={open} onClose={() => setOpen(false)} />
        </>
      );
    }
    const { container } = renderIn(<Harness />);
    const trigger = one(container, "[data-t]");
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = one(container, "dialog");
    expect(document.activeElement).toBe(dialog);
    fireEvent.click(one(container, '[data-nomli-part="close"]'));
    expect(container.querySelectorAll("dialog").length).toBe(0);
    expect(document.activeElement).toBe(trigger);
  });

  test("the drawer opens as a modal, so the page behind it is inert", () => {
    install({});
    const real = HTMLDialogElement.prototype.showModal;
    const opened: string[] = [];
    HTMLDialogElement.prototype.showModal = function () {
      opened.push(this.dataset["nomliPart"] ?? "");
      real.call(this);
    };
    try {
      renderIn(<CartDrawer open />);
    } finally {
      HTMLDialogElement.prototype.showModal = real;
    }
    expect(opened).toEqual(["cart-drawer"]);
  });

  test("Escape calls onClose once and leaves closing to the site", () => {
    install({});
    let closed = 0;
    const { container } = renderIn(<CartDrawer open onClose={() => closed++} />);
    const cancel = new Event("cancel", { cancelable: true });
    fireEvent(one(container, "dialog"), cancel);
    expect(closed).toBe(1);
    expect(cancel.defaultPrevented).toBe(true);
  });

  test("a press on the backdrop closes the drawer and one inside it does not", () => {
    install({});
    let closed = 0;
    const { container } = renderIn(<CartDrawer open onClose={() => closed++} />);
    const dialog = one(container, "dialog");
    dialog.getBoundingClientRect = () => new DOMRect(100, 0, 200, 400);
    const drag = (from: Element, to: Element, fromX: number, toX: number) => {
      fireEvent.mouseDown(from, { clientX: fromX, clientY: 20 });
      fireEvent.click(to, { clientX: toX, clientY: 20 });
    };
    const heading = one(container, "h2");
    drag(dialog, dialog, 150, 150);
    drag(heading, heading, 50, 50);
    expect(closed).toBe(0);
    drag(dialog, dialog, 50, 50);
    expect(closed).toBe(1);
  });

  test("a drag that starts in the drawer and ends on the backdrop keeps it open", () => {
    install({});
    let closed = 0;
    const { container } = renderIn(<CartDrawer open onClose={() => closed++} />);
    const dialog = one(container, "dialog");
    dialog.getBoundingClientRect = () => new DOMRect(100, 0, 200, 400);
    fireEvent.mouseDown(one(container, "h2"), { clientX: 150, clientY: 20 });
    fireEvent.click(dialog, { clientX: 50, clientY: 20 });
    expect(closed).toBe(0);
  });

  test("the trigger gets focus back under StrictMode, where the page behind is inert", () => {
    install({});
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" data-t onClick={() => setOpen(true)}>
            open
          </button>
          <CartDrawer open={open} onClose={() => setOpen(false)} />
        </>
      );
    }
    const { container } = renderIn(
      <StrictMode>
        <Harness />
      </StrictMode>,
    );
    const trigger = one(container, "[data-t]");
    const focus = trigger.focus.bind(trigger);
    trigger.focus = () => {
      if (!container.querySelector("dialog[open]")) focus();
    };
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.click(one(container, '[data-nomli-part="close"]'));
    expect(document.activeElement).toBe(trigger);
  });

  test("a drawer the browser closes by itself opens again while the site keeps it open", () => {
    install({});
    const { container } = renderIn(<CartDrawer open />);
    const dialog = one(container, "dialog") as HTMLDialogElement;
    dialog.close();
    expect(dialog.open).toBe(true);
  });

  test("the dialogs bring a plain look that any class on the site beats", () => {
    const html = renderToString(
      <Dialog part="cart-drawer" labelledBy="title" onClose={undefined}>
        a
      </Dialog>,
    );
    const css = /data-href="nomli-dialog"[^>]*>([^<]*)</.exec(html)?.[1] ?? "";
    const selectors = css.match(/[^{}]+(?=\{)/g) ?? [];
    for (const part of ["modifier-choice", "cart-drawer"]) {
      expect(selectors.some((s) => s.includes(`[data-nomli-part="${part}"]`))).toBe(true);
    }
    for (const s of selectors) expect(s.replace(/:where\([^)]*\)/g, "")).toMatch(/^[a-z ]+$/);
  });

  test("removing a line keeps focus in the drawer", async () => {
    install({ lines: [quotedLine] });
    const { container } = renderIn(<CartDrawer open />, { storage: stored([line]) });
    const remove = one(container, '[data-nomli-part="remove"]');
    remove.focus();
    fireEvent.click(remove);
    await waitFor(() => container.querySelector('[data-nomli-part="cart-empty"]'));
    expect(document.activeElement).toBe(one(container, "dialog"));
  });

  test("a stale refusal is not applied to a different line", async () => {
    const other = "77777777-7777-4777-8777-777777777777";
    const api = install({
      lines: [],
      refused: [{ index: 0, itemId: ITEM_ID, code: "ordering.item_unavailable" }],
    });
    const { container } = renderIn(<CartDrawer open />, {
      storage: stored([{ itemId: other, qty: 1, modifierIds: [] }]),
    });
    await waitFor(() => api.calls.some((c) => c.url.pathname.endsWith("/cart/quote")));
    await sleep(30);
    expect(container.querySelectorAll('[data-nomli-part="cart-refused"]').length).toBe(0);
  });

  test("a stale refusal does not hand a row another line's quote", async () => {
    const b = "77777777-7777-4777-8777-777777777777";
    const c = "88888888-8888-4888-8888-888888888888";
    const api = install({
      lines: [{ ...quotedLine, itemId: c, name: "Cee" }],
      refused: [{ index: 0, itemId: ITEM_ID, code: "ordering.item_unavailable" }],
    });
    const { container } = renderIn(<CartDrawer open />, {
      storage: stored([
        { itemId: b, qty: 1, modifierIds: [] },
        { itemId: c, qty: 1, modifierIds: [] },
      ]),
    });
    await waitFor(() => api.calls.some((cl) => cl.url.pathname.endsWith("/cart/quote")));
    await sleep(30);
    const rows = container.querySelectorAll('[data-nomli-part="cart-line"]');
    expect(rows[0]?.textContent).not.toContain("Cee");
  });

  test("rows are not named from a quote that does not match the cart", async () => {
    const api = install({ lines: [quotedLine] });
    const other = "77777777-7777-4777-8777-777777777777";
    const { container } = renderIn(<CartDrawer open />, {
      storage: stored([line, { itemId: other, qty: 1, modifierIds: [] }]),
    });
    await waitFor(() => api.calls.some((c) => c.url.pathname.endsWith("/cart/quote")));
    await sleep(30);
    expect(container.querySelectorAll('[aria-busy="false"]').length).toBeGreaterThan(0);
    expect(container.textContent).not.toContain("Zinger");
  });

  test("the delivery fee row appears only when a fee is charged", async () => {
    install({ lines: [quotedLine], deliveryFee: { ...money(15000), formatted: "FEE 150" } });
    const first = renderIn(<CartDrawer open />, { storage: stored([line]) });
    await waitFor(() => first.container.textContent?.includes("FEE 150"));
    first.unmount();
    install({ lines: [quotedLine], deliveryFee: null });
    const second = renderIn(<CartDrawer open />, { storage: stored([line]) });
    await waitFor(() => second.container.querySelector('[data-nomli-part="cart-totals"]'));
    expect([...second.container.querySelectorAll("dt")].map((e) => e.textContent)).toEqual([
      "Subtotal",
      "Tax",
      "Total",
    ]);
  });

  test("a charge problem is explained", async () => {
    install({ lines: [quotedLine], charges: { status: "below_tier_minimum" } });
    const { container } = renderIn(<CartDrawer open />, { storage: stored([line]) });
    const note = await waitFor(() => container.querySelector('[data-nomli-part="cart-charges"]'));
    expect(note.getAttribute("data-code")).toBe("below_tier_minimum");
    expect(note.textContent).not.toBe("");
  });

  test("a failed quote shows an alert and keeps the cart lines", async () => {
    fakeApi({
      branches: () => ({ body: { branches: [branch(BRANCH_A)] } }),
      "cart/quote": () => ({ status: 422, body: { code: "cart.invalid", title: "bad" } }),
    }).install();
    const { container } = renderIn(<CartDrawer open />, { storage: stored([line]) });
    await waitFor(() => container.querySelector('[role="alert"]'));
    expect(container.querySelectorAll('[data-nomli-part="cart-line"]').length).toBe(1);
  });

  test("remove drops the line it sits on", async () => {
    const other = "77777777-7777-4777-8777-777777777777";
    install({ lines: [quotedLine] });
    const { container, storage } = renderIn(<CartDrawer open />, {
      storage: stored([line, { itemId: other, qty: 1, modifierIds: [] }]),
    });
    const buttons = container.querySelectorAll('[data-nomli-part="remove"]');
    fireEvent.click(buttons[1] as HTMLElement);
    expect(
      (JSON.parse(storage.getItem(cartKey) as string) as { lines: { itemId: string }[] }).lines.map(
        (l) => l.itemId,
      ),
    ).toEqual([ITEM_ID]);
  });

  test("the quantity buttons and remove change the stored cart", async () => {
    install({ lines: [quotedLine] });
    const { container, storage } = renderIn(<CartDrawer open />, { storage: stored([line]) });
    await waitFor(() => container.querySelector('[data-nomli-part="qty-inc"]'));
    fireEvent.click(one(container, '[data-nomli-part="qty-inc"]'));
    const qty = () =>
      (JSON.parse(storage.getItem(cartKey) as string) as { lines: { qty: number }[] }).lines[0]
        ?.qty;
    expect(qty()).toBe(3);
    fireEvent.click(one(container, '[data-nomli-part="qty-dec"]'));
    expect(qty()).toBe(2);
    fireEvent.click(one(container, '[data-nomli-part="remove"]'));
    expect(JSON.parse(storage.getItem(cartKey) as string).lines).toEqual([]);
  });

  test("choosing delivery changes the stored fulfillment", async () => {
    install({ lines: [quotedLine] });
    const { queryByRole, storage } = renderIn(<CartDrawer open />, { storage: stored([line]) });
    fireEvent.click(await waitFor(() => queryByRole("radio", { name: /Delivery/ })));
    expect(JSON.parse(storage.getItem(cartKey) as string).fulfillment).toBe("delivery");
  });

  test("the close button calls onClose", () => {
    install({});
    let closed = 0;
    const { container } = renderIn(<CartDrawer open onClose={() => closed++} />);
    fireEvent.click(one(container, '[data-nomli-part="close"]'));
    expect(closed).toBe(1);
  });
});
