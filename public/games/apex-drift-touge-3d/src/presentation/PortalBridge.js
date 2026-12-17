/**
 * Origin-verified portal communication bridge for Jazz GamePortal.
 */
export class PortalBridge {
  constructor() {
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
      window.parent.postMessage({ type, ...payload }, this.targetOrigin);
    }
  }

  ready() {
    this._post('GAME_READY', { game: 'apex-drift-touge-3d' });
  }

  score(score, round) {
    this._post('GAME_SCORE', { score, round });
  }

  over(score, round) {
    this._post('GAME_OVER', { score, round });
  }
}
