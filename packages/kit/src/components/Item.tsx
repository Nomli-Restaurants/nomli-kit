import type { Item as ItemData, ItemSummary } from "@nomli/storefront-api";
import type { ReactNode } from "react";
import { Image } from "./Image.tsx";
import { Price } from "./Price.tsx";

export type ItemProps = {
  item: ItemSummary | ItemData;
  className?: string;
  children?: ReactNode;
};

export function Item({ item, className, children }: ItemProps) {
  return (
    <article className={className} data-nomli-part="item">
      <Image image={item.image} alt="" data-nomli-part="item-image" />
      <h3 data-nomli-part="item-name">{item.name}</h3>
      {item.description ? <p data-nomli-part="item-description">{item.description}</p> : null}
      {item.badges.length > 0 ? (
        <ul data-nomli-part="item-badges">
          {item.badges.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      ) : null}
      <Price money={item.price} />
      {item.compareAt ? (
        <s data-nomli-part="item-compare-at">
          <Price money={item.compareAt} />
        </s>
      ) : null}
      {children ? <div data-nomli-part="item-actions">{children}</div> : null}
    </article>
  );
}
