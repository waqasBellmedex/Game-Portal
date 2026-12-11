import type { CategorySummary, GameFilter, GameItem } from "@/types/game";

export interface GameCatalogProvider {
  listGames(filter?: GameFilter): Promise<GameItem[]>;
  getGameBySlug(slug: string): Promise<GameItem | null>;
  listCategories(): Promise<CategorySummary[]>;
}
