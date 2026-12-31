import type { Fulfillment } from "@nomli/storefront-api";
import { type ReactNode, useEffect, useState } from "react";
import { useCheckout, useSelection } from "../hooks.ts";
import { en } from "../strings/en.ts";

export type CheckoutButtonProps = {
  /** The cart's delivery or pickup choice when left out. */
  fulfillment?: Fulfillment;
  className?: string;
  children?: ReactNode;
};

export function CheckoutButton(props: CheckoutButtonProps) {
  const { className, children } = props;
  const { start } = useCheckout();
  const { lines, branchId, fulfillment: chosen, ready } = useSelection();
  const fulfillment = props.fulfillment ?? chosen;
  const known = ready || props.fulfillment !== undefined;
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  // Back can restore this page as it was left, with checkout still pending.
  useEffect(() => {
    const shown = (e: PageTransitionEvent) => {
      if (e.persisted) setPending(false);
    };
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, []);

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
        disabled={pending || lines.length === 0 || branchId === null || !known}
        onClick={press}
      >
        {children ?? en.checkout}
      </button>
      {failed ? <p role="alert">{en.checkoutFailed}</p> : null}
    </>
  );
}
