/**
 * Global site configuration. Single source of truth for brand-level
 * values used in metadata, navigation and footer.
 */
export const siteConfig = {
  name: "AERIVA",
  description: "AERIVA — official website.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
} as const;

export type SiteConfig = typeof siteConfig;
