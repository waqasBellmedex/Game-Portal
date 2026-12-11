import Image from "next/image";
import Link from "next/link";
import { Play } from "lucide-react";
import type { GameItem } from "@/types/game";

interface GameCardProps {
  game: GameItem;
}

export function GameCard({ game }: GameCardProps) {
  return (
    <Link href={`/play/${game.slug}`} className="game-card-link">
      <article className="game-card">
        <Image
          src={game.thumbnail}
          alt={game.title}
          width={640}
          height={400}
          unoptimized
          loading="lazy"
        />
        <header className="px-3 pt-2.5 pb-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className="inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
              style={{
                backgroundColor: "var(--surface-elevated)",
                color: "var(--brand-accent)",
              }}
            >
              {game.category}
            </span>
            {game.featured && (
              <span
                className="text-[11px] font-semibold"
                style={{ color: "var(--brand-gold)" }}
              >
                Top Pick
              </span>
            )}
          </div>
          <h3 className="mt-1.5 text-sm sm:text-base font-bold leading-snug line-clamp-1">
            {game.title}
          </h3>
        </header>
        <p
          className="px-3 text-xs leading-relaxed line-clamp-2"
          style={{ color: "var(--text-muted)" }}
        >
          {game.description}
        </p>
        <footer className="mt-auto flex items-center justify-between px-3 pt-2.5 pb-3 text-xs font-semibold">
          <span
            className="capitalize"
            style={{ color: "var(--text-muted)" }}
          >
            {game.orientation === "any" ? "Auto-fit" : game.orientation}
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-white"
            style={{ backgroundColor: "var(--brand-accent)" }}
          >
            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
            Play
          </span>
        </footer>
      </article>
    </Link>
  );
}
