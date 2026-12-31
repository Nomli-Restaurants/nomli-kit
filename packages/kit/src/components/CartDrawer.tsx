import type { CartLineInput, CartQuote } from "@nomli/storefront-api";
import { type ReactNode, useId } from "react";
import { useCart } from "../hooks.ts";
import { en } from "../strings/en.ts";
import { CheckoutButton } from "./CheckoutButton.tsx";
import { Dialog } from "./Dialog.tsx";
import { FulfillmentPicker } from "./FulfillmentPicker.tsx";
import { Price } from "./Price.tsx";

export type CartDrawerProps = {
  open: boolean;
  onClose?: () => void;
  className?: string;
  children?: ReactNode;
};

type QuotedLine = CartQuote["lines"][number];
type Refusal = CartQuote["refused"][number];
type Row = { index: number; line: CartLineInput; quoted?: QuotedLine; refusedCode?: string };

const chargeMessage: Record<CartQuote["charges"]["status"], string | null> = {
  ok: null,
  location_required: en.chargesLocationRequired,
  out_of_delivery_area: en.chargesOutOfDeliveryArea,
  below_tier_minimum: en.chargesBelowMinimum,
};

const refusalText = (code: string) =>
  Object.hasOwn(en.refusals, code) ? (en.refusals[code] as string) : en.lineRefused;

function rowsOf(lines: CartLineInput[], quote: CartQuote | null): Row[] {
  const refused = new Map((quote?.refused ?? []).map((r) => [r.index, r]));
  const consistent = [...refused.entries()].every(([i, r]) => lines[i]?.itemId === r.itemId);
  const aligned =
    quote !== null && consistent && quote.lines.length + refused.size === lines.length;
  let next = 0;
  return lines.map((line, index) => {
    const refusal: Refusal | undefined = refused.get(index);
    if (refusal && refusal.itemId === line.itemId) {
      return { index, line, refusedCode: refusal.code };
    }
    return { index, line, ...(aligned ? { quoted: quote.lines[next++] } : {}) };
  });
}

function CartDrawerBody({ onClose, className, children }: Omit<CartDrawerProps, "open">) {
  const cart = useCart();
  const headingId = useId();
  const { quote, lines } = cart;
  const rows = rowsOf(lines, quote.data);
  const q = quote.data;
  const chargeNote = q ? chargeMessage[q.charges.status] : null;

  return (
    <Dialog
      part="cart-drawer"
      labelledBy={headingId}
      onClose={onClose}
      className={className}
      busy={quote.loading}
    >
      <h2 id={headingId}>{en.cartTitle}</h2>
      <button type="button" data-nomli-part="close" onClick={onClose}>
        {en.close}
      </button>
      {lines.length === 0 ? (
        <p data-nomli-part="cart-empty">{en.cartEmpty}</p>
      ) : (
        <>
          <FulfillmentPicker />
          <ul>
            {rows.map((row) => (
              <li
                key={`${row.line.itemId}:${row.line.modifierIds.join(",")}`}
                data-nomli-part="cart-line"
              >
                {row.refusedCode !== undefined ? (
                  <p role="alert" data-nomli-part="cart-refused" data-code={row.refusedCode}>
                    {refusalText(row.refusedCode)}
                  </p>
                ) : (
                  <>
                    <span data-nomli-part="cart-line-name">
                      {row.quoted?.name ?? en.pricesUpdating}
                    </span>
                    {row.quoted?.modifiers.length ? (
                      <span data-nomli-part="cart-line-modifiers">
                        {row.quoted.modifiers.map((m) => m.name).join(", ")}
                      </span>
                    ) : null}
                    <Price money={row.quoted?.lineTotal} />
                  </>
                )}
                <button
                  type="button"
                  data-nomli-part="qty-dec"
                  aria-label={en.decrease}
                  onClick={() => cart.setQty(row.index, row.line.qty - 1)}
                >
                  -
                </button>
                <span data-nomli-part="qty">{row.line.qty}</span>
                <button
                  type="button"
                  data-nomli-part="qty-inc"
                  aria-label={en.increase}
                  onClick={() => cart.setQty(row.index, row.line.qty + 1)}
                >
                  +
                </button>
                <button
                  type="button"
                  data-nomli-part="remove"
                  onClick={() => cart.remove(row.index)}
                >
                  {en.remove}
                </button>
              </li>
            ))}
          </ul>
          {quote.error ? <p role="alert">{en.loadFailed}</p> : null}
          {chargeNote ? (
            <p role="status" data-nomli-part="cart-charges" data-code={q?.charges.status}>
              {chargeNote}
            </p>
          ) : null}
          {q ? (
            <dl data-nomli-part="cart-totals">
              <dt>{en.subtotal}</dt>
              <dd>
                <Price money={q.subtotal} />
              </dd>
              <dt>{en.tax}</dt>
              <dd>
                <Price money={q.tax} />
              </dd>
              {q.deliveryFee ? (
                <>
                  <dt>{en.deliveryFee}</dt>
                  <dd>
                    <Price money={q.deliveryFee} />
                  </dd>
                </>
              ) : null}
              <dt>{en.total}</dt>
              <dd>
                <Price money={q.total} />
              </dd>
            </dl>
          ) : null}
          {children}
          <CheckoutButton />
        </>
      )}
    </Dialog>
  );
}

export function CartDrawer({ open, ...rest }: CartDrawerProps) {
  return open ? <CartDrawerBody {...rest} /> : null;
}
