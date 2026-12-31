import { z } from "zod";
import { ImageFocalSchema } from "./image-focal.ts";
import { TenantSocialLinksSchema } from "./social.ts";

export const Fulfillment = z.enum(["pickup", "delivery"]);
export type Fulfillment = z.infer<typeof Fulfillment>;

export const CartLineInput = z
  .object({
    itemId: z.uuid(),
    qty: z.int().min(1).max(99),
    modifierIds: z.array(z.uuid()).max(25).default([]),
  })
  .strict();
export type CartLineInput = z.infer<typeof CartLineInput>;

export const CartInput = z
  .object({
    branchId: z.uuid(),
    fulfillment: Fulfillment,
    lines: z.array(CartLineInput).min(1).max(30),
    location: z.object({ lat: z.number(), lng: z.number() }).optional(),
  })
  .strict();
export type CartInput = z.infer<typeof CartInput>;

export const WIDTH_PLACEHOLDER = "{width}";

export const Money = z.object({
  amountMinor: z.int(),
  currency: z.string().length(3),
  formatted: z.string(),
});
export type Money = z.infer<typeof Money>;

export const Image = z.object({
  url: z.url(),
  thumbnailUrl: z.url().nullable(),
  transformUrl: z
    .string()
    .refine((v) => v.includes(WIDTH_PLACEHOLDER), "transformUrl must carry {width}")
    .nullable(),
  focal: ImageFocalSchema,
});
export type Image = z.infer<typeof Image>;

const Url = z.string().url();

export const Shop = z.object({
  name: z.string(),
  slug: z.string(),
  currency: z.string().length(3),
  contactEmail: z.string().nullable(),
  bookingUrl: Url.nullable(),
  appLinks: z
    .object({ iosAppStoreId: z.string().nullable(), androidPackageName: z.string() })
    .nullable(),
  logoUrl: Url.nullable(),
  faviconUrl: Url.nullable(),
  socialLinks: TenantSocialLinksSchema,
  brand: z.object({
    themeId: z.string(),
    primaryColor: z.string().nullable(),
    accentColor: z.string().nullable(),
    fontHeadline: z.string().nullable(),
    fontBody: z.string().nullable(),
  }),
  taxBps: z.int(),
  orderingOrigin: Url,
});
export type Shop = z.infer<typeof Shop>;

const DayHours = z.object({
  dayOfWeek: z.int().min(0).max(6),
  isClosed: z.boolean(),
  openTime: z.string().nullable(),
  closeTime: z.string().nullable(),
});

export const BranchSummary = z.object({
  id: z.uuid(),
  name: z.string(),
  city: z.string().nullable(),
  country: z.string().nullable(),
  currency: z.string().length(3),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  fulfillment: z.array(Fulfillment),
  isOpenNow: z.boolean(),
  nextOpensAt: z.string().nullable(),
  todaysHours: DayHours.nullable(),
});
export type BranchSummary = z.infer<typeof BranchSummary>;

export const Branches = z.object({ branches: z.array(BranchSummary) });
export type Branches = z.infer<typeof Branches>;

export const Branch = BranchSummary.extend({
  operatingHours: z.array(DayHours),
  deliveryEtaMinutes: z.int().nullable(),
  delivery: z
    .object({
      tiers: z.array(
        z.object({
          tier: z.string(),
          fee: Money,
          minOrder: Money.nullable(),
          freeOver: Money.nullable(),
          tenders: z.array(z.string()),
        }),
      ),
    })
    .nullable(),
});
export type Branch = z.infer<typeof Branch>;

export const ItemSummary = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  price: Money,
  compareAt: Money.nullable(),
  badges: z.array(z.string()),
  image: Image.nullable(),
  hasModifiers: z.boolean(),
});
export type ItemSummary = z.infer<typeof ItemSummary>;

const ModifierGroup = z.object({
  id: z.uuid(),
  name: z.string(),
  selection: z.enum(["single", "multi"]),
  minSelect: z.int(),
  maxSelect: z.int().nullable(),
  options: z.array(
    z.object({ id: z.uuid(), name: z.string(), priceDelta: Money, isDefault: z.boolean() }),
  ),
});

export const Item = ItemSummary.extend({
  price: Money.nullable(),
  compareAt: Money.nullable(),
  available: z.boolean(),
  modifierGroups: z.array(ModifierGroup).nullable(),
});
export type Item = z.infer<typeof Item>;

export const Category = z.object({ id: z.string(), name: z.string(), slug: z.string() });

export const Menu = z.object({
  branchId: z.uuid(),
  categories: z.array(Category.extend({ items: z.array(ItemSummary) })),
});
export type Menu = z.infer<typeof Menu>;

export const Categories = z.object({
  categories: z.array(Category.extend({ itemCount: z.int() })),
});
export type Categories = z.infer<typeof Categories>;

export const Deals = z.object({
  categories: z.array(Category.extend({ items: z.array(ItemSummary) })),
});
export type Deals = z.infer<typeof Deals>;

const Cta = z.object({ label: z.string(), url: z.string().nullable() });

export const ContentBlock = z.discriminatedUnion("type", [
  z.object({
    id: z.string(),
    type: z.literal("hero"),
    heading: z.string().nullable(),
    subheading: z.string().nullable(),
    images: z.array(Image),
    ctas: z.array(Cta),
  }),
  z.object({
    id: z.string(),
    type: z.literal("text"),
    title: z.string().nullable(),
    body: z.string().nullable(),
    image: Image.nullable(),
  }),
  z.object({ id: z.string(), type: z.literal("gallery"), images: z.array(Image) }),
  z.object({
    id: z.string(),
    type: z.literal("testimonials"),
    entries: z.array(
      z.object({ quote: z.string(), author: z.string(), rating: z.int().min(1).max(5).nullable() }),
    ),
  }),
  z.object({
    id: z.string(),
    type: z.literal("accolades"),
    entries: z.array(z.object({ text: z.string(), logo: Image.nullable() })),
  }),
  z.object({
    id: z.string(),
    type: z.literal("announcement"),
    text: z.string(),
    url: z.string().nullable(),
    dismissible: z.boolean(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("promo"),
    text: z.string().nullable(),
    image: Image.nullable(),
  }),
]);
export type ContentBlock = z.infer<typeof ContentBlock>;

export const Content = z.object({
  pages: z.object({
    home: z.array(ContentBlock),
    about: z.array(ContentBlock),
    locations: z.array(ContentBlock),
  }),
});
export type Content = z.infer<typeof Content>;

export const QuotedLine = z.object({
  itemId: z.uuid(),
  name: z.string(),
  qty: z.int(),
  unitPrice: Money,
  modifiers: z.array(z.object({ id: z.uuid(), name: z.string(), priceDelta: Money })),
  lineTotal: Money,
  imageUrl: z.string().nullable(),
});

export const CartQuote = z.object({
  branchId: z.uuid(),
  fulfillment: Fulfillment,
  lines: z.array(QuotedLine),
  refused: z.array(z.object({ index: z.int(), itemId: z.uuid(), code: z.string() })),
  subtotal: Money,
  tax: Money,
  deliveryFee: Money.nullable(),
  total: Money,
  charges: z.object({
    status: z.enum(["ok", "location_required", "out_of_delivery_area", "below_tier_minimum"]),
  }),
});
export type CartQuote = z.infer<typeof CartQuote>;

export const Handoff = z.object({ url: z.url() });
export type Handoff = z.infer<typeof Handoff>;
