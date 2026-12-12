"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  LayoutGrid,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCw,
  X,
} from "lucide-react";
import { portalConfig } from "@/config/portal.config";
import { isTrustedGameOrigin } from "@/lib/origin";
import { gameBridgeMessageSchema } from "@/lib/validation";
import type { GameItem } from "@/types/game";

interface GameRunnerProps {
  game: GameItem;
  relatedGames: GameItem[];
}

export function GameRunner({ game, relatedGames }: GameRunnerProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMobileDrawer, setShowMobileDrawer] = useState(false);
  const [lastScore, setLastScore] = useState<number | null>(null);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (iframe?.contentDocument?.readyState === "complete") {
      setIsLoaded(true);
    }
    const timer = window.setTimeout(() => setIsLoaded(true), 2000);
    return () => window.clearTimeout(timer);
  }, [reloadKey, game.entryUrl]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedGameOrigin(event, window.location.href)) {
        return;
      }
      const parsed = gameBridgeMessageSchema.safeParse(event.data);
      if (!parsed.success) return;

      if (portalConfig.features.enableGameBridgeLogs) {
        console.info("[GameBridge]", game.slug, parsed.data);
      }

      if (parsed.data.type === "GAME_READY") {
        setIsLoaded(true);
      }

      if (
        (parsed.data.type === "GAME_SCORE" ||
          parsed.data.type === "GAME_OVER") &&
        typeof parsed.data.score === "number"
      ) {
        setLastScore(parsed.data.score);
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [game.slug]);

  const handleRestart = () => {
    setIsLoaded(false);
    setReloadKey((k) => k + 1);
  };

  const toggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Mobile Safari gracefully stays inside 100dvh container
    }
  };

  return (
    <div className="flex h-dvh w-dvw flex-col overflow-hidden bg-[#07090f] text-white">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b-2 border-amber-400/70 bg-[#0d101b] px-3 py-2 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Portal
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-xs font-bold sm:text-base">
              {game.title}
            </h1>
            {game.controlsHint && (
              <p className="hidden truncate text-[11px] text-amber-300/80 sm:block">
                {game.controlsHint}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {lastScore !== null && (
            <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
              Score: {lastScore}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowMobileDrawer((v) => !v)}
            aria-label="More games"
            className="inline-flex h-8 items-center gap-1 rounded-full bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20 lg:hidden"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-amber-400" />
            Games
          </button>
          <button
            type="button"
            onClick={handleRestart}
            aria-label="Restart game"
            title="Restart game"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <RotateCw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-amber-400 text-zinc-950 hover:bg-amber-300"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 gap-4 overflow-hidden p-0 lg:p-4">
        <div
          ref={stageRef}
          className="relative min-h-0 flex-1 overflow-hidden bg-black lg:rounded-2xl lg:border lg:border-amber-400/25 lg:shadow-2xl"
        >
          {!isLoaded && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#07090f]">
              <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
              <p className="text-xs font-semibold tracking-wide text-zinc-300">
                Loading {game.title}...
              </p>
            </div>
          )}
          <iframe
            key={reloadKey}
            ref={iframeRef}
            src={game.entryUrl}
            title={game.title}
            onLoad={() => setIsLoaded(true)}
            sandbox="allow-scripts allow-same-origin allow-pointer-lock"
            allow="fullscreen; autoplay"
            className="h-full w-full border-0"
          />
        </div>

        <aside
          aria-label="More games"
          className="hidden min-h-0 w-80 shrink-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111524] lg:flex xl:w-96"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
            <h2 className="text-sm font-bold text-amber-400">More Games</h2>
            <span className="text-[11px] text-zinc-400">
              {relatedGames.length} available
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <div className="grid grid-cols-2 auto-rows-max gap-3">
              {relatedGames.map((item) => (
                <Link
                  key={item.slug}
                  href={`/play/${item.slug}`}
                  className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#191f34] transition hover:border-amber-400"
                >
                  <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-[#0d101b]">
                    <Image
                      src={item.thumbnail}
                      alt={item.title}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  </div>
                  <div className="p-2">
                    <p className="truncate text-xs font-bold text-white group-hover:text-amber-300">
                      {item.title}
                    </p>
                    <p className="truncate text-[10px] text-zinc-400">
                      {item.category}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {showMobileDrawer && (
        <div className="fixed inset-0 z-40 flex flex-col bg-black/85 backdrop-blur-sm lg:hidden">
          <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-[#0d101b] px-4 py-3">
            <h2 className="text-sm font-bold text-amber-400">Switch Game</h2>
            <button
              type="button"
              onClick={() => setShowMobileDrawer(false)}
              aria-label="Close games drawer"
              className="rounded-full bg-white/10 p-1.5 text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="grid grid-cols-2 auto-rows-max gap-3 sm:grid-cols-3">
              {relatedGames.map((item) => (
                <Link
                  key={item.slug}
                  href={`/play/${item.slug}`}
                  onClick={() => setShowMobileDrawer(false)}
                  className="flex flex-col overflow-hidden rounded-xl border border-white/15 bg-[#111524]"
                >
                  <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-[#0d101b]">
                    <Image
                      src={item.thumbnail}
                      alt={item.title}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  </div>
                  <p className="truncate px-2.5 py-2 text-xs font-bold text-white">
                    {item.title}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
