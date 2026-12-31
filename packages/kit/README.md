# @nomli/kit

React components and hooks for building a restaurant site on Nomli: menu, cart, branch picker and
checkout.

```sh
npm install @nomli/kit react react-dom
```

```tsx
import { Menu, NomliProvider } from "@nomli/kit";

export function App() {
  return (
    <NomliProvider publishableKey="nomli_pk_..." tenant="your-slug">
      <Menu />
    </NomliProvider>
  );
}
```

## Delivery or pickup

`FulfillmentPicker` shows what the selected branch offers, and `CartDrawer` includes it. Until the
visitor chooses, the cart uses delivery when the branch offers it: checkout asks for an address, so
a wrong guess is noticed there.

`CheckoutButton` hands off the cart's choice. Show the picker beside every checkout button you place
outside the drawer, so nobody orders a pickup they expected at the door:

```tsx
<FulfillmentPicker />
<CheckoutButton />
```

For your own controls, `useFulfillment()` returns `options`, `value` and `set`.

## Cart and options dialogs

`CartDrawer` and the options dialog of `AddToCart` are native `<dialog>` elements, opened as modals:
the page behind is inert. Escape or a press outside closes the options dialog, and for `CartDrawer`
it calls your `onClose`.

They bring a plain look that gives way to any class or attribute selector in your CSS. CSS inside a
cascade layer, Tailwind 4 utilities included, needs its important form there, such as `p-0!`.

```css
[data-nomli-part="modifier-choice"] { background: #fff7f3; }
[data-nomli-part="cart-drawer"]::backdrop { background: rgb(0 0 0 / 0.5); }
```

Dim the page with `::backdrop`. An overlay element of your own sits behind the modal and takes no
clicks.

## Powered by Nomli

Sites hosted on Nomli must show a visible "Powered by Nomli" line that links to https://nomli.co.
`NomliProvider` adds a plain one after your site. To choose its place and look, render `PoweredBy`
inside the provider; only yours then shows. Place it once, because every `PoweredBy` prints a line.

```tsx
<footer>
  <PoweredBy className="credit" />
</footer>
```

A line without a class has a plain built in style. With `className` the look is yours, and CSS can
also use the `[data-nomli-part="powered-by"]` selector. Keep `NomliProvider`
inside `<body>`, because the line is printed next to its children. `nomli kit deploy` refuses a
build without the line.

To start from a complete site, use `@nomli/kit-cli`. Guides are at https://nomli.co/developers/kit.
