/**
 * Procedural WebAudio SFX (`RoyalBlockBlitz.Presentation`).
 */
export class SoundFx {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx && typeof window !== "undefined") {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  _tone(freq, dur, type = "triangle", gainVal = 0.12, delay = 0) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(gainVal, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playPickup() {
    this._tone(420, 0.07, "sine", 0.09);
  }

  playPlace() {
    this._tone(210, 0.08, "triangle", 0.14);
    this._tone(340, 0.06, "sine", 0.08, 0.015);
  }

  playInvalid() {
    this._tone(140, 0.12, "sawtooth", 0.07);
  }

  playLineClear(combo = 1) {
    const base = 523.25 * Math.pow(1.06, Math.min(6, combo - 1));
    this._tone(base, 0.16, "triangle", 0.14, 0);
    this._tone(base * 1.25, 0.18, "triangle", 0.13, 0.06);
    this._tone(base * 1.5, 0.24, "sine", 0.14, 0.12);
  }

  playBombBlast() {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.38);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.42);
    this._tone(680, 0.22, "sine", 0.1, 0.08);
  }

  playVictory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone(f, 0.28, "triangle", 0.14, i * 0.09);
    });
  }

  playGameOver() {
    [330, 293.66, 246.94].forEach((f, i) => {
      this._tone(f, 0.24, "sawtooth", 0.08, i * 0.13);
    });
  }
}
