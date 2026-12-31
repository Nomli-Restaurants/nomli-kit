import { useId } from "react";
import { useSelection } from "../hooks.ts";
import { useKit } from "../provider.tsx";
import { en } from "../strings/en.ts";

/** Delivery or pickup, from what the selected branch offers. */
export function FulfillmentPicker({ className }: { className?: string | undefined }) {
  const { options, fulfillment, loaded } = useSelection();
  const { cart } = useKit();
  const name = useId();
  if (options.length === 0)
    return loaded ? (
      <p role="status" data-nomli-part="fulfillment-none">
        {en.noFulfillment}
      </p>
    ) : null;
  return (
    <fieldset className={className} data-nomli-part="fulfillment">
      <legend>{en.fulfillmentLegend}</legend>
      {options.map((f) => (
        <label key={f}>
          <input
            type="radio"
            name={name}
            checked={fulfillment === f}
            onChange={() => cart.setFulfillment(f)}
          />
          {f === "pickup" ? en.pickup : en.delivery}
        </label>
      ))}
    </fieldset>
  );
}
