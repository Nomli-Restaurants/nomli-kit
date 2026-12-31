import { z } from "zod";

export const SocialPlatformSchema = z.enum([
  "instagram",
  "facebook",
  "tiktok",
  "whatsapp",
  "snapchat",
  "x",
  "youtube",
  "googleMaps",
  "website",
  "threads",
  "linkedin",
  "telegram",
  "pinterest",
]);
export type SocialPlatform = z.infer<typeof SocialPlatformSchema>;

export const SOCIAL_PLATFORMS = SocialPlatformSchema.options;

const SocialLinkUrl = z.url({ protocol: /^https$/ }).max(2048); // https-only; normalization emits https

export const SocialLinkSchema = z
  .object({
    platform: SocialPlatformSchema,
    url: SocialLinkUrl,
  })
  .strict();
export type SocialLink = z.infer<typeof SocialLinkSchema>;

// host === suffix OR host endsWith "." + suffix, after stripping a leading "www.".
const SOCIAL_HOST_ALLOWLIST: Record<Exclude<SocialPlatform, "website">, string[]> = {
  instagram: ["instagram.com"],
  facebook: ["facebook.com", "fb.com", "fb.me"],
  tiktok: ["tiktok.com"],
  whatsapp: ["wa.me", "whatsapp.com"],
  snapchat: ["snapchat.com"],
  x: ["x.com", "twitter.com"],
  youtube: ["youtube.com", "youtu.be"],
  googleMaps: ["google.com", "maps.app.goo.gl"],
  threads: ["threads.net", "threads.com"],
  linkedin: ["linkedin.com"],
  telegram: ["t.me", "telegram.me"],
  pinterest: ["pinterest.com", "pin.it"],
};

export const TenantSocialLinksSchema = z
  .array(SocialLinkSchema)
  .max(SocialPlatformSchema.options.length)
  .superRefine((links, ctx) => {
    const seen = new Set<string>();
    links.forEach((l, i) => {
      if (seen.has(l.platform)) {
        ctx.addIssue({ code: "custom", path: [i, "platform"], message: "duplicate platform" });
      }
      seen.add(l.platform);
      // This refine runs even when z.url() already failed, so new URL() can throw.
      if (l.platform !== "website") {
        let host: string | null = null;
        try {
          host = new URL(l.url).hostname.toLowerCase().replace(/^www\./, "");
        } catch {
          host = null;
        }
        if (host !== null) {
          const ok = SOCIAL_HOST_ALLOWLIST[l.platform].some(
            (s) => host === s || host.endsWith(`.${s}`),
          );
          if (!ok) {
            ctx.addIssue({
              code: "custom",
              path: [i, "url"],
              message: `url host must match ${l.platform}`,
            });
          }
        }
      }
    });
  });
export type TenantSocialLinks = z.infer<typeof TenantSocialLinksSchema>;
