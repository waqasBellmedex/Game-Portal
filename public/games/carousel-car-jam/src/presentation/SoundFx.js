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

  _tone(freq, dur, type = "triangle", vol = 0.11, delay = 0) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playDrive() {
    this._tone(260, 0.09, "triangle", 0.12);
    this._tone(390, 0.09, "sine", 0.09, 0.05);
  }

  playBlocked() {
    this._tone(130, 0.12, "sawtooth", 0.08);
  }

  playBoard() {
    this._tone(660, 0.08, "sine", 0.1);
  }

  playDepart() {
    this._tone(523.25, 0.12, "triangle", 0.13, 0);
    this._tone(659.25, 0.14, "triangle", 0.13, 0.07);
    this._tone(783.99, 0.18, "sine", 0.14, 0.14);
  }

  playVictory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this._tone(f, 0.24, "triangle", 0.13, i * 0.09));
  }

  playFail() {
    [311.13, 277.18, 220].forEach((f, i) => this._tone(f, 0.25, "sawtooth", 0.08, i * 0.14));
  }
}
