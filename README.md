# Nomli Kit

Build a restaurant's website with React and host it on [Nomli](https://nomli.co). The menu, prices,
opening hours and cart come from the restaurant's Nomli account; the pages and the design are yours.

Guides: https://nomli.co/developers/kit

## Quick start

The npm packages are being published. Until they are, work from a clone of this repository.

You need Node.js 22.22 or newer and a Nomli restaurant. On the restaurant's Website screen, turn on
Nomli Kit mode: the screen then shows the publishable key.

```sh
npm install --global @nomli/kit-cli
nomli kit init my-site --tenant your-slug
cd my-site
npm install
export NOMLI_PUBLISHABLE_KEY=nomli_pk_...
nomli kit dev
```

On `localhost` only restaurants that Nomli has enabled for development send menu data. Any other
restaurant answers once the site is deployed.

To deploy, use the deploy token from the Website screen. It is shown once:

```sh
export NOMLI_DEPLOY_TOKEN=nomli_dt_...
nomli kit deploy
```

The command prints a preview address. Publish the deployment from the Website screen.

## How it works

- A site is static files. The starter uses React Router and prerenders every page without prices.
- In the browser, `@nomli/kit` reads the menu, branches and prices from the Storefront API with the
  publishable key. A price change shows without a new deployment.
- The cart lives in the browser. The checkout button hands it to the restaurant's Nomli ordering
  pages, which price it again and take the order.
- `nomli kit deploy` builds the site, checks its files and uploads the ones Nomli does not have yet.
- Every site shows a "Powered by Nomli" line. `NomliProvider` adds it, and `<PoweredBy />` lets you
  choose its place and look.

The publishable key is public and safe in a page. The deploy token is a secret: keep it out of the
site's code and out of git.

## Packages

| Folder | Package | What it is |
| --- | --- | --- |
| `packages/kit` | `@nomli/kit` | React components and hooks |
| `packages/kit-cli` | `@nomli/kit-cli` | The `nomli` command |
| `packages/storefront-api` | `@nomli/storefront-api` | Client, schemas and OpenAPI document |
| `packages/deploy-spec` | `@nomli/deploy-spec` | Rules for an uploaded site or theme |
| `packages/kit-starter` | not published | The site `nomli kit init` copies |

See [CONTRIBUTING.md](CONTRIBUTING.md) to work on the code. Licensed under [MIT](LICENSE).
