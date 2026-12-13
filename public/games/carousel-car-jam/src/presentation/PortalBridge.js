export class PortalBridge {
  constructor(slug) {
    this.slug = slug;
  }

  _send(type, payload = {}) {
    if (typeof window === "undefined" || window.parent === window) return;
    try {
      window.parent.postMessage({ type, slug: this.slug, ...payload }, window.location.origin);
    } catch {
      // Ignore cross-origin sandboxes cleanly
    }
  }

  notifyReady() {
    this._send("GAME_READY");
  }

  reportScore(score) {
    this._send("GAME_SCORE", { score });
  }

  reportGameOver(score) {
    this._send("GAME_OVER", { score });
  }
}
