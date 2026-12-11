import rawCatalog from "@/data/games.json";
import { gamesCatalogSchema } from "@/lib/validation";
import type { CategorySummary, GameFilter, GameItem } from "@/types/game";
import type { GameCatalogProvider } from "./GameCatalogProvider";

function toCategorySlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export class LocalJsonCatalogProvider implements GameCatalogProvider {
  private readonly games: GameItem[];

  constructor() {
    const parsed = gamesCatalogSchema.parse(rawCatalog);
    this.games = parsed.filter((game) => game.enabled);
  }

  async listGames(filter?: GameFilter): Promise<GameItem[]> {
    const query = filter?.query?.trim().toLowerCase() ?? "";
    const category = filter?.category?.trim().toLowerCase() ?? "";

    return this.games.filter((game) => {
      if (filter?.featuredOnly && !game.featured) {
        return false;
      }
      if (category && category !== "all") {
        if (toCategorySlug(game.category) !== toCategorySlug(category)) {
          return false;
        }
      }
      if (query) {
        const haystack =
          `${game.title} ${game.description} ${game.category}`.toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }
      return true;
    });
  }

  async getGameBySlug(slug: string): Promise<GameItem | null> {
    return this.games.find((game) => game.slug === slug) ?? null;
  }

  async listCategories(): Promise<CategorySummary[]> {
    const counts = new Map<string, CategorySummary>();

    for (const game of this.games) {
      const slug = toCategorySlug(game.category);
      const existing = counts.get(slug);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(slug, { name: game.category, slug, count: 1 });
      }
    }

    return Array.from(counts.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }
}
