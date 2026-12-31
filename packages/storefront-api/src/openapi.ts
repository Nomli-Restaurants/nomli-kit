import { z } from "zod";
import {
  Branch,
  Branches,
  CartInput,
  CartQuote,
  Categories,
  Content,
  Deals,
  Handoff,
  Item,
  Menu,
  Shop,
} from "./schemas.ts";
import { STOREFRONT_API_VERSION } from "./version.ts";

type Json = Record<string, unknown>;
type Operation = Json & { parameters?: { name: string }[] };
type Param = { name: string; in: "query" | "path"; required: boolean; description: string };

const BASE = `/storefront/${STOREFRONT_API_VERSION}`;
const GATE_ERRORS = [
  "storefront.key_required",
  "storefront.key_invalid",
  "storefront.origin_not_allowed",
  "tenant.not_found",
  "rate_limit.exceeded",
];

const KEY: Param = {
  name: "key",
  in: "query",
  required: true,
  description: "Publishable key, nomli_pk_ followed by 32 characters.",
};
const BRANCH_ID: Param = {
  name: "branchId",
  in: "query",
  required: true,
  description: "Branch id from the branches endpoint.",
};
const pathParam = (name: string, description: string): Param => ({
  name,
  in: "path",
  required: true,
  description,
});

const schemaOf = (s: z.ZodType, io: "input" | "output"): Json =>
  z.toJSONSchema(s, { io, target: "draft-2020-12" }) as Json;

const problem = (codes: string[]): Json => ({
  description: `Problem document. Codes: ${codes.join(", ")}.`,
  content: {
    "application/problem+json": {
      schema: {
        type: "object",
        properties: {
          type: { type: "string" },
          status: { type: "integer" },
          code: { type: "string", enum: codes },
          title: { type: "string" },
        },
      },
    },
  },
});

type Route = {
  path: string;
  method: "get" | "post";
  summary: string;
  params: Param[];
  gated: boolean;
  request?: z.ZodType;
  response?: z.ZodType;
  errors: Record<number, string[]>;
  cache: string;
};

const READ = "private, max-age=60";
const SLOW = "private, max-age=300";
const BRANCH_ERRORS = { 404: ["storefront.branch_not_found"], 422: ["storefront.branch_required"] };

const ROUTES: Route[] = [
  {
    path: "/shop",
    method: "get",
    summary: "The shop profile and brand.",
    params: [],
    gated: true,
    response: Shop,
    errors: {},
    cache: SLOW,
  },
  {
    path: "/branches",
    method: "get",
    summary: "Branches with today's hours.",
    params: [],
    gated: true,
    response: Branches,
    errors: {},
    cache: READ,
  },
  {
    path: "/branches/{id}",
    method: "get",
    summary: "One branch with hours and delivery tiers.",
    params: [pathParam("id", "Branch id.")],
    gated: true,
    response: Branch,
    errors: { 404: ["storefront.branch_not_found"] },
    cache: READ,
  },
  {
    path: "/menu",
    method: "get",
    summary: "The menu for a branch, grouped by category.",
    params: [BRANCH_ID],
    gated: true,
    response: Menu,
    errors: BRANCH_ERRORS,
    cache: READ,
  },
  {
    path: "/categories",
    method: "get",
    summary: "Categories with item counts for a branch.",
    params: [BRANCH_ID],
    gated: true,
    response: Categories,
    errors: BRANCH_ERRORS,
    cache: READ,
  },
  {
    path: "/items/{handle}",
    method: "get",
    summary: "One item by id or slug, with modifiers.",
    params: [pathParam("handle", "Item id or slug."), { ...BRANCH_ID, required: false }],
    gated: true,
    response: Item,
    errors: { 404: ["storefront.item_not_found", "storefront.branch_not_found"] },
    cache: READ,
  },
  {
    path: "/deals",
    method: "get",
    summary: "Deal items for a branch, grouped by category.",
    params: [BRANCH_ID],
    gated: true,
    response: Deals,
    errors: BRANCH_ERRORS,
    cache: READ,
  },
  {
    path: "/content",
    method: "get",
    summary: "Owner content blocks for the home, about and locations pages.",
    params: [],
    gated: true,
    response: Content,
    errors: {},
    cache: SLOW,
  },
  {
    path: "/cart/quote",
    method: "post",
    summary: "Price a cart on the server.",
    params: [],
    gated: true,
    request: CartInput,
    response: CartQuote,
    errors: {
      404: ["storefront.branch_not_found"],
      409: ["ordering.amount_out_of_range"],
      413: ["request.body_too_large"],
      422: ["storefront.cart_invalid", "storefront.fulfillment_not_offered"],
    },
    cache: "no-store",
  },
  {
    path: "/checkout/handoff",
    method: "post",
    summary: "Build the checkout URL for a cart.",
    params: [],
    gated: true,
    request: CartInput,
    response: Handoff,
    errors: {
      404: ["storefront.branch_not_found"],
      409: ["ordering.amount_out_of_range"],
      413: ["request.body_too_large"],
      422: [
        "storefront.cart_invalid",
        "storefront.fulfillment_not_offered",
        "storefront.handoff_too_large",
      ],
    },
    cache: "no-store",
  },
];

function operation(r: Route): Json {
  const params: Json[] = [...(r.gated ? [KEY] : []), ...r.params].map((p) => ({
    name: p.name,
    in: p.in,
    required: p.required,
    description: p.description,
    schema: { type: "string" },
  }));
  const responses: Json = {};
  if (r.response) {
    responses["200"] = {
      description: "Success.",
      headers: { "Cache-Control": { schema: { type: "string", const: r.cache } } },
      content: { "application/json": { schema: schemaOf(r.response, "output") } },
    };
  }
  const errors = { ...r.errors, 404: [...(r.errors[404] ?? []), "tenant.not_found"] };
  for (const [status, codes] of Object.entries(errors)) responses[status] = problem(codes);
  responses["401"] = problem(GATE_ERRORS.slice(0, 2));
  responses["403"] = problem([GATE_ERRORS[2] as string]);
  responses["429"] = problem([GATE_ERRORS[4] as string]);
  return {
    summary: r.summary,
    parameters: params,
    ...(r.request
      ? {
          requestBody: {
            required: true,
            content: { "application/json": { schema: schemaOf(r.request, "input") } },
          },
        }
      : {}),
    responses,
  };
}

const KEYLESS: Record<string, Json> = {
  "/nomli.js": {
    get: {
      summary: "The nomli.js runtime bundle. Served to any caller.",
      parameters: [],
      responses: {
        "200": {
          description: "JavaScript module.",
          content: { "text/javascript": { schema: { type: "string" } } },
        },
        "503": problem(["storefront.runtime_unavailable"]),
      },
    },
  },
  "/openapi.json": {
    get: {
      summary: "This document. Served to any caller.",
      parameters: [],
      responses: {
        "200": {
          description: "OpenAPI 3.1 document.",
          content: { "application/json": { schema: { type: "object" } } },
        },
      },
    },
  },
  "/images/w{width}/{key}": {
    get: {
      summary: "A resized copy of a tenant image. Served to any caller.",
      parameters: [
        pathParam("width", "One of the widths listed in an image transformUrl."),
        pathParam("key", "Image reference taken from an image transformUrl."),
      ],
      responses: {
        "302": { description: "Redirect to the resized image." },
        "404": problem(["storefront.image_not_found"]),
        "503": problem(["storefront.image_unavailable"]),
      },
    },
  },
};

export function buildOpenApi() {
  const paths: Record<string, Json> = {};
  for (const r of ROUTES)
    paths[`${BASE}${r.path}`] = { ...paths[`${BASE}${r.path}`], [r.method]: operation(r) };
  for (const [p, item] of Object.entries(KEYLESS)) paths[`${BASE}${p}`] = item;
  return {
    openapi: "3.1.0",
    info: {
      title: "Nomli Storefront API",
      version: STOREFRONT_API_VERSION,
      description:
        "Public read and cart endpoints for a Nomli restaurant. Every gated request carries a publishable key in the key query parameter from a site origin the tenant owns.",
    },
    servers: [{ url: "https://api.nomli.co" }],
    paths,
  } as {
    openapi: string;
    info: Json;
    servers: Json[];
    paths: Record<string, Record<string, Operation>>;
  };
}

export function serializeOpenApi(doc: unknown): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}
