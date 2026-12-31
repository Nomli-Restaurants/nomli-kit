import type { Money } from "@nomli/storefront-api";
import { type ReactNode, useSyncExternalStore } from "react";

export type PriceProps = {
  money: Money | null | undefined;
  className?: string;
  children?: (formatted: string) => ReactNode;
};

const subscribe = () => () => {};

export function Price({ money, className, children }: PriceProps) {
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!mounted || !money) {
    return (
      <span
        className={className}
        data-nomli-part="price"
        data-nomli-state="pending"
        aria-hidden="true"
        style={{ display: "inline-block", width: "6ch" }}
      />
    );
  }
  return (
    <span className={className} data-nomli-part="price">
      {children ? children(money.formatted) : money.formatted}
    </span>
  );
}
