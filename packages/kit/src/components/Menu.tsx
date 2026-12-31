import type { ItemSummary, Menu as MenuData } from "@nomli/storefront-api";
import { Fragment, type ReactNode } from "react";
import { useMenu } from "../hooks.ts";
import { en } from "../strings/en.ts";
import { AddToCart } from "./AddToCart.tsx";
import { Item } from "./Item.tsx";

export type MenuProps = {
  branchId?: string;
  className?: string;
  renderItem?: (item: ItemSummary) => ReactNode;
  renderCategory?: (category: MenuData["categories"][number], items: ReactNode) => ReactNode;
};

const defaultItem = (item: ItemSummary) => (
  <Item item={item}>
    <AddToCart item={item} />
  </Item>
);

export function Menu({ branchId, className, renderItem = defaultItem, renderCategory }: MenuProps) {
  const { data, error } = useMenu(branchId ? { branchId } : {});
  if (error) return <p role="alert">{en.loadFailed}</p>;
  if (!data) return <p role="status">{en.loading}</p>;
  return (
    <div className={className} data-nomli-part="menu">
      {data.categories
        .filter((c) => c.items.length > 0)
        .map((category) => {
          const items = category.items.map((item) => <div key={item.id}>{renderItem(item)}</div>);
          return (
            <Fragment key={category.id}>
              {renderCategory ? (
                renderCategory(category, items)
              ) : (
                <section data-nomli-part="category">
                  <h2 data-nomli-part="category-name">{category.name}</h2>
                  {items}
                </section>
              )}
            </Fragment>
          );
        })}
    </div>
  );
}
