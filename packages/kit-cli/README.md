# @nomli/kit-cli

Creates, runs and deploys Nomli Kit sites.

```sh
npm install --global @nomli/kit-cli
nomli kit init my-site --tenant your-slug
cd my-site
npm install
export NOMLI_PUBLISHABLE_KEY=nomli_pk_...
nomli kit dev
```

To upload a deployment, set `NOMLI_DEPLOY_TOKEN` to a deploy token from the Website screen and run
`nomli kit deploy`. `nomli theme push` and `nomli theme pull` do the same for child themes.

A Kit site must show the "Powered by Nomli" line. `@nomli/kit` adds it, and `nomli kit deploy`
refuses a build whose html and js files do not contain it.

Run `nomli kit help` for every command. Guides are at https://nomli.co/developers/kit.
