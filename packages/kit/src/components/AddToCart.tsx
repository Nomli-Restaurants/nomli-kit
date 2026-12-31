import type { Item as ItemData, ItemSummary } from "@nomli/storefront-api";
import { type ReactNode, type RefObject, useId, useState } from "react";
import { useItem } from "../hooks.ts";
import { useKit } from "../provider.tsx";
import { en } from "../strings/en.ts";
import { Price } from "./Price.tsx";
import { useDialog } from "./use-dialog.ts";

export type AddToCartProps = { item: ItemSummary | ItemData; className?: string };

type Group = NonNullable<ItemData["modifierGroups"]>[number];

const defaultsOf = (groups: Group[]) =>
  Object.fromEntries(
    groups.map((g) => [g.id, g.options.filter((o) => o.isDefault).map((o) => o.id)]),
  );

const groupOk = (g: Group, picked: string[]) =>
  picked.length >= g.minSelect && (g.maxSelect === null || picked.length <= g.maxSelect);

function ModifierChoice(props: {
  itemId: string;
  name: string;
  onConfirm(modifierIds: string[]): void;
  onCancel(): void;
}) {
  const { data, error } = useItem(props.itemId);
  const [chosen, setChosen] = useState<Record<string, string[]> | null>(null);
  const label = en.itemOptions.replace("{name}", props.name);
  const headingId = useId();
  const radioScope = useId();
  const dialog = useDialog(props.onCancel);
  const cancel = (
    <button type="button" data-nomli-part="cancel" onClick={props.onCancel}>
      {en.cancel}
    </button>
  );
  const frame = (body: ReactNode) => (
    <div
      {...dialog}
      ref={dialog.ref as RefObject<HTMLDivElement>}
      role="dialog"
      aria-labelledby={headingId}
      data-nomli-part="modifier-choice"
    >
      <h2 id={headingId}>{label}</h2>
      {body}
    </div>
  );
  if (error)
    return frame(
      <>
        <p role="alert">{en.loadFailed}</p>
        {cancel}
      </>,
    );
  if (!data)
    return frame(
      <>
        <p role="status">{en.loading}</p>
        {cancel}
      </>,
    );

  const groups = data.modifierGroups ?? [];
  const picks = chosen ?? defaultsOf(groups);
  const set = (g: Group, ids: string[]) => setChosen({ ...picks, [g.id]: ids });
  const valid = data.available && groups.every((g) => groupOk(g, picks[g.id] ?? []));

  return frame(
    <>
      {groups.map((g) => {
        const current = picks[g.id] ?? [];
        return (
          <fieldset key={g.id} data-nomli-part="modifier-group">
            <legend>
              {g.name}
              {g.minSelect > 0 ? ` (${en.required})` : ""}
            </legend>
            {g.options.map((o) => {
              const on = current.includes(o.id);
              const single = g.selection === "single";
              const full = g.maxSelect !== null && current.length >= g.maxSelect;
              return (
                <label key={o.id}>
                  <input
                    type={single ? "radio" : "checkbox"}
                    name={`${radioScope}-${g.id}`}
                    checked={on}
                    disabled={!single && !on && full}
                    onChange={() => {
                      if (single) set(g, [o.id]);
                      else set(g, on ? current.filter((id) => id !== o.id) : [...current, o.id]);
                    }}
                    onClick={() => {
                      if (single && on && g.minSelect === 0) set(g, []);
                    }}
                  />
                  {o.name} <Price money={o.priceDelta} />
                </label>
              );
            })}
          </fieldset>
        );
      })}
      <button
        type="button"
        data-nomli-part="confirm"
        disabled={!valid}
        onClick={() => valid && props.onConfirm(groups.flatMap((g) => picks[g.id] ?? []))}
      >
        {en.confirm}
      </button>
      {cancel}
    </>,
  );
}

export function AddToCart({ item, className }: AddToCartProps) {
  const { cart } = useKit();
  const [choosing, setChoosing] = useState(false);
  const unavailable = "available" in item && !item.available;

  const press = () => {
    if (unavailable) return;
    if (item.hasModifiers) setChoosing(true);
    else cart.add({ itemId: item.id, qty: 1, modifierIds: [] });
  };

  return (
    <>
      <button
        type="button"
        className={className}
        data-nomli-part="add-to-cart"
        disabled={unavailable}
        onClick={press}
      >
        {unavailable ? en.unavailable : item.hasModifiers ? en.chooseOptions : en.addToCart}
      </button>
      {choosing ? (
        <ModifierChoice
          itemId={item.id}
          name={item.name}
          onCancel={() => setChoosing(false)}
          onConfirm={(modifierIds) => {
            cart.add({ itemId: item.id, qty: 1, modifierIds });
            setChoosing(false);
          }}
        />
      ) : null}
    </>
  );
}
