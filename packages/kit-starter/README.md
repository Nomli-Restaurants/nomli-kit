# Nomli Kit starter

A React Router site with static prerender, built on `@nomli/kit`.

```sh
export NOMLI_PUBLISHABLE_KEY=nomli_pk_...
nomli kit dev
nomli kit deploy
```

Pages are prerendered without prices. Menu data and prices load in the browser from the
Storefront API, so a deploy never goes stale. Ordering is handed to the ordering host by the
checkout button; do not add a `/menu` or `/cart` page.

Nomli adds the title, description, share tags and restaurant data to each page when it serves the
site. To write your own for a page, render `<Seo title="..." description="..." />` from `@nomli/kit`.

Unknown addresses get the prerendered `/404` page, which is the `*` route in `app/routes.ts`. A dynamic
route such as `dishes/:slug` needs a prerendered page for every slug, or a fixed list of routes.

The footer shows "Powered by Nomli" with `<PoweredBy />` from `@nomli/kit`. Sites hosted on Nomli
must keep it visible. Move it or style it with `className`.

<!-- repo only -->
In this repository the build script is `build:site`; `nomli kit init` copies it as `build`, which
`nomli kit deploy` runs.
