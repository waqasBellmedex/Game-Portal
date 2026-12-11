export type GameOrientation = "portrait" | "landscape" | "any";

export type LicenseType = "MIT" | "Apache-2.0" | "CC0" | "Commercial";

export interface GameLicense {
  type: LicenseType;
  sourceUrl: string;
}

export interface GameItem {
  slug: string;
  title: string;
  description: string;
  category: string;
  thumbnail: string;
  entryUrl: string;
  orientation: GameOrientation;
  featured: boolean;
  enabled: boolean;
  accentColor?: string;
  controlsHint?: string;
  license: GameLicense;
}

export interface GameFilter {
  category?: string;
  query?: string;
  featuredOnly?: boolean;
}

export interface CategorySummary {
  name: string;
  slug: string;
  count: number;
}

export type GameBridgeEvent =
  | { type: "GAME_READY"; slug?: string }
  | { type: "GAME_SCORE"; score: number; slug?: string }
  | { type: "GAME_OVER"; score?: number; slug?: string };
