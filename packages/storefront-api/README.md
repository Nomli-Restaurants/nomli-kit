# @nomli/storefront-api

A typed client for the Nomli Storefront API, with the Zod schemas and the OpenAPI document.

```sh
npm install @nomli/storefront-api
```

```ts
import { createStorefrontClient } from "@nomli/storefront-api";

const nomli = createStorefrontClient({
  apiBase: "https://api.nomli.co",
  key: "nomli_pk_...",
});
const { branches } = await nomli.branches();
```

The key is a publishable key from the Website screen and is safe in a browser. The OpenAPI document
is at `@nomli/storefront-api/openapi/2027-01.json`.
