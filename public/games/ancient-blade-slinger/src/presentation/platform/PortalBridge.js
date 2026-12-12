/**
 * Jazz Portal Bridge (`IJazzPortalService`) wrapping `window.JazzPortal` and Next.js parent postMessage (`FEAT-012`).
 * Gracefully degrades to standalone safe no-ops when `window.JazzPortal` is absent.
 */
export class PortalBridge {
  constructor(slug = "ancient-blade-slinger") {
    this.slug = slug;
  }

  notifyReady() {
    try {
      window.parent?.postMessage({ type: "GAME_READY", slug: this.slug }, "*");
    } catch {
      // Ignore cross-origin restrictions
    }
  }

  reportScore(score) {
    const cleanScore = Math.max(0, Math.floor(score || 0));
    try {
      window.JazzPortal?.submitScore?.(cleanScore);
    } catch {
      // Safe fallback
    }
    try {
      window.parent?.postMessage(
        { type: "GAME_SCORE", score: cleanScore, slug: this.slug },
        "*"
      );
    } catch {
      // Ignore cross-origin restrictions
    }
  }

  reportGameOver(score) {
    const cleanScore = Math.max(0, Math.floor(score || 0));
    try {
      window.parent?.postMessage(
        { type: "GAME_OVER", score: cleanScore, slug: this.slug },
        "*"
      );
    } catch {
      // Ignore
    }
  }

  syncCoins(delta) {
    try {
      window.JazzPortal?.addCoins?.(Math.floor(delta || 0));
    } catch {
      // Safe fallback
    }
  }

  hasRewardedAdSupport() {
    return typeof window.JazzPortal?.showRewardedAd === "function";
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
      // Graceful standalone simulator reward if no portal ad SDK exists
      onSuccess?.();
    } catch {
      onFail?.();
    }
  }

  async toggleFullscreen(targetEl = document.documentElement) {
    try {
      if (!document.fullscreenElement) {
        await targetEl.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Mobile Safari / restricted iframe fallback
    }
  }
}
