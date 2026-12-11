import { PortalCatalog } from "@/components/PortalCatalog";
import { PortalHeader } from "@/components/PortalHeader";
import { portalConfig } from "@/config/portal.config";
import { getGameCatalogProvider } from "@/services/catalog";

export default async function HomePage() {
  const catalog = getGameCatalogProvider();
  const [games, categories] = await Promise.all([
    catalog.listGames(),
    catalog.listCategories(),
  ]);

  return (
    <div className="flex min-h-dvh flex-col">
      <PortalHeader />

      <main className="flex-1 pt-5">
        <PortalCatalog games={games} categories={categories} />
      </main>

      <footer
        className="border-t py-5 text-center text-xs"
        style={{
          borderColor: "var(--border-subtle)",
          color: "var(--text-muted)",
        }}
      >
        <div className="mx-auto max-w-6xl px-4">
          <span>
            {portalConfig.brand.name} — {portalConfig.brand.tagline}
          </span>
        </div>
      </footer>
    </div>
  );
}
