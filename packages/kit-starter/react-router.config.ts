import type { Config } from "@react-router/dev/config";

export default {
  ssr: false,
  // Nomli serves /404 for unknown addresses, so only the "*" route may render it.
  prerender: ({ getStaticPaths }) => [...getStaticPaths(), "/404"],
} satisfies Config;
