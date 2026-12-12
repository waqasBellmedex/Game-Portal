/**
 * Jazz Portal Bridge (`window.JazzPortal` + Next.js postMessage) with safe standalone fallback (`FEAT-012`).
 */
export class PortalBridge {
  constructor(slug = "legion-gate-shooter") {
    this.slug = slug;
  }

  notifyReady() {
    try {
      window.parent?.postMessage({ type: "GAME_READY", slug: this.slug }, "*");
    } catch {
      // Ignore cross-origin frame restrictions
    }
  }

  reportScore(score) {
    const clean = Math.max(0, Math.floor(score || 0));
    try {
      window.JazzPortal?.submitScore?.(clean);
    } catch {
      // Ignore
    }
    try {
      window.parent?.postMessage({ type: "GAME_SCORE", score: clean, slug: this.slug }, "*");
    } catch {
      // Ignore
    }
  }

  reportGameOver(score) {
    const clean = Math.max(0, Math.floor(score || 0));
    try {
      window.parent?.postMessage({ type: "GAME_OVER", score: clean, slug: this.slug }, "*");
    } catch {
      // Ignore
    }
  }

  syncCredits(delta) {
    try {
      window.JazzPortal?.addCoins?.(Math.floor(delta || 0));
    } catch {
      // Ignore
    }
  }

  requestRewardedAd(placementId, onSuccess, onFail) {
    try {
      if (typeof window.JazzPortal?.showRewardedAd === "function") {
        window.JazzPortal.showRewardedAd(placementId, (ok) => {
          if (ok !== false) onSuccess?.();
          else onFail?.();
        });
        return;
      }
      onSuccess?.();
    } catch {
      onFail?.();
    }
  }

  async toggleFullscreen(el = document.documentElement) {
    try {
      if (!document.fullscreenElement) await el.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // Ignore Safari fullscreen restriction
    }
  }
}
