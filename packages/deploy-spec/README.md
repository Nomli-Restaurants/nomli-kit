# @nomli/deploy-spec

The rules a Nomli deployment has to meet: size limits, path rules, and the manifest schema for
site and theme uploads. `@nomli/kit-cli` runs these checks before it uploads.

```ts
import { checkSiteUpload, SiteManifestSchema } from "@nomli/deploy-spec";

const manifest = SiteManifestSchema.parse({ files });
const problems = checkSiteUpload(manifest);
```

Each problem has a `path` and a `reason`. An empty list means the manifest can be deployed.
