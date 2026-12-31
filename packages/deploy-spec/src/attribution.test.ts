import { expect, test } from "bun:test";
import { ATTRIBUTION_HTML, hasAttribution } from "./index.ts";

test("the line is found in html and in minified js", () => {
  for (const text of [
    ATTRIBUTION_HTML,
    "<a href=https://nomli.co data-nomli-part=powered-by>Powered by Nomli</a>",
    'e.jsx("a",{href:"https://nomli.co","data-nomli-part":"powered-by",children:t})',
    'jsx(`a`,{href:`https://nomli.co`,"data-nomli-part":`powered-by`})',
    String.raw`"<a href=\"https://nomli.co\" data-nomli-part=\"powered-by\">"`,
  ]) {
    expect(hasAttribution(text)).toBe(true);
  }
});

test("other Nomli text is not the line", () => {
  for (const text of [
    'const api="https://api.nomli.co"',
    '<a href="https://nomli.co">Nomli</a>',
    '<a href="https://nomli.co.example.com" data-nomli-part="powered-by">x</a>',
    '<button data-nomli-part="checkout">Powered by Nomli https://nomli.co</button>',
  ]) {
    expect(hasAttribution(text)).toBe(false);
  }
});
