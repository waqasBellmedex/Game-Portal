"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { portalConfig } from "@/config/portal.config";
import type { CategorySummary, GameItem } from "@/types/game";
import { GameCard } from "./GameCard";

interface PortalCatalogProps {
  games: GameItem[];
  categories: CategorySummary[];
}

export function PortalCatalog({ games, categories }: PortalCatalogProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games.filter((game) => {
      if (selectedCategory !== "all") {
        const catSlug = game.category
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
        if (catSlug !== selectedCategory) return false;
      }
      if (q) {
        const haystack =
          `${game.title} ${game.description} ${game.category}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [games, selectedCategory, searchQuery]);

  return (
    <section id="catalog" className="mx-auto w-full max-w-6xl px-4 pb-12">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Game categories"
          className="flex items-center gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === "all"}
            onClick={() => setSelectedCategory("all")}
            className="shrink-0 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-colors"
            style={{
              backgroundColor:
                selectedCategory === "all"
                  ? "var(--brand-accent)"
                  : "var(--surface-elevated)",
              color:
                selectedCategory === "all" ? "#ffffff" : "var(--text-primary)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            {portalConfig.ui.allCategoriesLabel} ({games.length})
          </button>

          {categories.map((cat) => {
            const active = selectedCategory === cat.slug;
            return (
              <button
                key={cat.slug}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(cat.slug)}
                className="shrink-0 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-colors"
                style={{
                  backgroundColor: active
                    ? "var(--brand-accent)"
                    : "var(--surface-elevated)",
                  color: active ? "#ffffff" : "var(--text-primary)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                {cat.name} ({cat.count})
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{ color: "var(--text-muted)" }}
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={portalConfig.ui.searchPlaceholder}
            aria-label={portalConfig.ui.searchPlaceholder}
            className="w-full rounded-full py-2 pl-9 pr-8 text-sm outline-none focus-visible:ring-2"
            style={{
              backgroundColor: "var(--surface-card)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-subtle)",
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1"
              style={{ color: "var(--text-muted)" }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {filteredGames.length === 0 ? (
        <div
          className="mt-8 rounded-2xl p-8 text-center"
          style={{
            backgroundColor: "var(--surface-card)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <p className="text-base font-semibold">
            {portalConfig.ui.emptyStateTitle}
          </p>
          <p
            className="mt-1 text-sm"
            style={{ color: "var(--text-muted)" }}
          >
            {portalConfig.ui.emptyStateSubtitle}
          </p>
        </div>
      ) : (
        <div className="game-grid mt-5">
          {filteredGames.map((game) => (
            <GameCard key={game.slug} game={game} />
          ))}
        </div>
      )}
    </section>
  );
}
