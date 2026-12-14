/**
 * Origin-verified portal communication bridge for Jazz GamePortal.
 */
export class PortalBridge {
  constructor() {
    this.targetOrigin = this._resolveOrigin();
  }

  _resolveOrigin() {
    try {
      if (document.referrer) {
        return new URL(document.referrer).origin;
      }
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
    this._post('GAME_READY', { game: 'one-line-draw' });
  }

  score(score, level) {
    this._post('GAME_SCORE', { score, level });
  }

  over(score, level) {
    this._post('GAME_OVER', { score, level });
  }
}
