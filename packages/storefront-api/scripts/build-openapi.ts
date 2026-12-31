import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildOpenApi, serializeOpenApi } from "../src/openapi.ts";
import { STOREFRONT_API_VERSION } from "../src/version.ts";

const out = join(import.meta.dir, "..", "openapi", `${STOREFRONT_API_VERSION}.json`);
writeFileSync(out, serializeOpenApi(buildOpenApi()));
console.log(`wrote ${out}`);
