import { portalConfig } from "@/config/portal.config";
import type { GameCatalogProvider } from "./GameCatalogProvider";
import { LocalJsonCatalogProvider } from "./LocalJsonCatalogProvider";

export function getGameCatalogProvider(): GameCatalogProvider {
  switch (portalConfig.providers.catalog) {
    case "local-json":
    default:
      return new LocalJsonCatalogProvider();
  }
}

export type { GameCatalogProvider };
