/**
 * Origin-verified communication bridge for Jazz GamePortal.
 */
export class PortalBridge {
  constructor(slug = 'pithoo-gol-garam') {
    this.slug = slug;
    this.targetOrigin = this._resolveOrigin();
  }

  _resolveOrigin() {
    try {
      if (document.referrer) return new URL(document.referrer).origin;
    } catch {
      // Ignore malformed referrer
    }
    return window.location.origin;
  }

  _post(type, payload = {}) {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type, slug: this.slug, ...payload }, this.targetOrigin);
    }
  }

  ready() {
    this._post('GAME_READY');
  }

  score(score) {
    if (typeof score === 'number' && Number.isFinite(score) && score >= 0) {
      this._post('GAME_SCORE', { score: Math.round(score) });
    }
  }

  over(score) {
    const safe = typeof score === 'number' && Number.isFinite(score) && score >= 0 ? Math.round(score) : 0;
    this._post('GAME_OVER', { score: safe });
  }
}
