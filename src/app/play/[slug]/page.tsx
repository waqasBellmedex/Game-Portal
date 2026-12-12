import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { GameRunner } from "@/components/GameRunner";
import { portalConfig } from "@/config/portal.config";
import { getGameCatalogProvider } from "@/services/catalog";

interface PlayPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const catalog = getGameCatalogProvider();
  const games = await catalog.listGames();
  return games.map((game) => ({ slug: game.slug }));
}

export async function generateMetadata({
  params,
}: PlayPageProps): Promise<Metadata> {
  const { slug } = await params;
  const catalog = getGameCatalogProvider();
  const game = await catalog.getGameBySlug(slug);

  if (!game) {
    return { title: portalConfig.brand.name };
  }

  return {
    title: `${game.title} — ${portalConfig.brand.name}`,
    description: game.description,
  };
}

async function PlayContent({ params }: PlayPageProps) {
  const { slug } = await params;
  const catalog = getGameCatalogProvider();
  const [game, allGames] = await Promise.all([
    catalog.getGameBySlug(slug),
    catalog.listGames(),
  ]);

  if (!game) {
    notFound();
  }

  const relatedGames = allGames
    .filter((item) => item.slug !== game.slug)
    .sort((a, b) => {
      const aSame = a.category === game.category ? 1 : 0;
      const bSame = b.category === game.category ? 1 : 0;
      if (aSame !== bSame) return bSame - aSame;
      return Number(b.featured) - Number(a.featured);
    });

  return <GameRunner game={game} relatedGames={relatedGames} />;
}

export default function PlayPage({ params }: PlayPageProps) {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-dvw items-center justify-center bg-[#07090f] text-xs font-semibold text-amber-300">
          Loading game...
        </div>
      }
    >
      <PlayContent params={params} />
    </Suspense>
  );
}
