import type { CartInput, Fulfillment, StorefrontClient } from "@nomli/storefront-api";
import { en } from "./strings/en.ts";

export async function startCheckout(
  client: StorefrontClient,
  cart: { branchId: string | null; lines: CartInput["lines"] },
  fulfillment: Fulfillment,
  navigate: (url: string) => void = (url) => location.assign(url),
): Promise<void> {
  if (!cart.branchId) throw new Error(en.noBranch);
  if (cart.lines.length === 0) throw new Error(en.emptyCart);
  const { url } = await client.handoff({ branchId: cart.branchId, fulfillment, lines: cart.lines });
  if (!/^https?:$/.test(new URL(url).protocol)) throw new Error(en.badHandoffUrl);
  navigate(url);
}
