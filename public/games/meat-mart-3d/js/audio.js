/**
 * Lightweight WebAudio sound synthesizer (zero external audio files needed).
 */
class SoundEffects {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone(freq, duration, type = "sine", gainVal = 0.08, delay = 0) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playPickup() {
    this._tone(520, 0.08, "triangle", 0.08, 0);
    this._tone(740, 0.09, "triangle", 0.07, 0.04);
  }

  playCash() {
    this._tone(880, 0.09, "sine", 0.09, 0);
    this._tone(1174, 0.14, "sine", 0.09, 0.06);
  }

  playUnlock() {
    this._tone(523, 0.1, "triangle", 0.1, 0);
    this._tone(659, 0.1, "triangle", 0.1, 0.08);
    this._tone(784, 0.14, "triangle", 0.1, 0.16);
    this._tone(1046, 0.22, "triangle", 0.1, 0.24);
  }

  playCook() {
    this._tone(420, 0.08, "sine", 0.06, 0);
    this._tone(630, 0.1, "sine", 0.07, 0.05);
  }
}

export const sfx = new SoundEffects();
