import type { SubscriptionProviderKind } from "@/types/subscription";

export type CatalogProviderKind = "local-json";

export interface NavItemConfig {
  label: string;
  href: string;
}

export interface PortalConfig {
  brand: {
    name: string;
    shortName: string;
    tagline: string;
    partnerBadge: string;
  };
  pricing: {
    currency: string;
    dailyAmount: number;
    taxLabel: string;
    displayText: string;
  };
  features: {
    subscriptionEnabled: boolean;
    showDemoModeBanner: boolean;
    enableGameBridgeLogs: boolean;
  };
  providers: {
    catalog: CatalogProviderKind;
    subscription: SubscriptionProviderKind;
  };
  ui: {
    heroEyebrow: string;
    heroTitle: string;
    heroSubtitle: string;
    allCategoriesLabel: string;
    searchPlaceholder: string;
    emptyStateTitle: string;
    emptyStateSubtitle: string;
  };
  navigation: NavItemConfig[];
}

function readEnv(key: string, fallback: string): string {
  const value = process.env[key];
  return value && value.trim().length > 0 ? value.trim() : fallback;
}

function readBoolEnv(key: string, fallback: boolean): boolean {
  const value = process.env[key];
  if (!value) return fallback;
  return value.toLowerCase() === "true";
}

function readNumEnv(key: string, fallback: number): number {
  const value = process.env[key];
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const currency = readEnv("NEXT_PUBLIC_PORTAL_CURRENCY", "PKR");
const dailyAmount = readNumEnv("NEXT_PUBLIC_PORTAL_DAILY_PRICE", 12);
const taxLabel = readEnv("NEXT_PUBLIC_PORTAL_TAX_LABEL", "incl. tax");

export const portalConfig: PortalConfig = {
  brand: {
    name: readEnv("NEXT_PUBLIC_PORTAL_NAME", "Game Portal"),
    shortName: readEnv("NEXT_PUBLIC_PORTAL_SHORT_NAME", "Game Portal"),
    tagline: readEnv(
      "NEXT_PUBLIC_PORTAL_TAGLINE",
      "Instant browser games — zero downloads, ad-free play."
    ),
    partnerBadge: process.env.NEXT_PUBLIC_PARTNER_BADGE?.trim() ?? "",
  },
  pricing: {
    currency,
    dailyAmount,
    taxLabel,
    displayText: `${currency} ${dailyAmount}/day (${taxLabel})`,
  },
  features: {
    subscriptionEnabled: readBoolEnv("NEXT_PUBLIC_SUBSCRIPTION_ENABLED", false),
    showDemoModeBanner: readBoolEnv("NEXT_PUBLIC_DEMO_BANNER", false),
    enableGameBridgeLogs: readBoolEnv("NEXT_PUBLIC_GAME_BRIDGE_LOGS", false),
  },
  providers: {
    catalog: "local-json",
    subscription: readBoolEnv("NEXT_PUBLIC_SUBSCRIPTION_ENABLED", false)
      ? "mock-jazz"
      : "noop",
  },
  ui: {
    heroEyebrow: readEnv("NEXT_PUBLIC_HERO_EYEBROW", "Instant HTML5 Hub"),
    heroTitle: readEnv(
      "NEXT_PUBLIC_HERO_TITLE",
      "Tap, Play & Compete Right in Your Browser"
    ),
    heroSubtitle: readEnv(
      "NEXT_PUBLIC_HERO_SUBTITLE",
      "Curated lightweight mobile games built for fast 4G loading and touch controls."
    ),
    allCategoriesLabel: "All Games",
    searchPlaceholder: "Search games or genres...",
    emptyStateTitle: "No matching games found",
    emptyStateSubtitle: "Try clearing your search or switching categories.",
  },
  navigation: [
    { label: "Home", href: "/" },
    { label: "Categories", href: "/#catalog" },
  ],
};
