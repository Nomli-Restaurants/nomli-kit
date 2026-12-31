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
