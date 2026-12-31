import type { Fulfillment } from "@nomli/storefront-api";
import { type ReactNode, useState } from "react";
import { useBranchId, useCartState, useCheckout } from "../hooks.ts";
import { en } from "../strings/en.ts";

export type CheckoutButtonProps = {
  fulfillment: Fulfillment;
  className?: string;
  children?: ReactNode;
};

export function CheckoutButton({ fulfillment, className, children }: CheckoutButtonProps) {
  const { start } = useCheckout();
  const { lines } = useCartState();
  const branchId = useBranchId();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const press = async () => {
    setPending(true);
    setFailed(false);
    try {
      await start(fulfillment);
    } catch {
      setFailed(true);
      setPending(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={className}
        data-nomli-part="checkout"
        disabled={pending || lines.length === 0 || branchId === null}
        onClick={press}
      >
        {children ?? en.checkout}
      </button>
      {failed ? <p role="alert">{en.checkoutFailed}</p> : null}
    </>
  );
}
