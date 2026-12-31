export type CartFulfillment = "pickup" | "delivery";

export const checkoutFulfillment = (cart: { fulfillment: CartFulfillment }): CartFulfillment =>
  cart.fulfillment;
