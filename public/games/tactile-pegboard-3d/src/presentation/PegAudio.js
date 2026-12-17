/**
 * Procedural WebAudio for Stretch Pegboard (grab, snap, reject, win, lose).
 */
export class PegAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ctx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  _tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    const ctx = this._ctx();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playGrab() {
    this._tone(520, 0.07, 'triangle', 0.09, 700);
  }

  playSnap() {
    this._tone(300, 0.09, 'triangle', 0.2, 120);
    this._tone(880, 0.12, 'sine', 0.1, 1300, 0.02);
  }

  playReject() {
    this._tone(150, 0.16, 'sawtooth', 0.1, 90);
  }

  playUndo() {
    this._tone(620, 0.1, 'triangle', 0.1, 380);
  }

  playHint() {
    this._tone(740, 0.1, 'sine', 0.1);
    this._tone(990, 0.14, 'sine', 0.1, null, 0.09);
  }

  playWin() {
    [523, 659, 784, 1047].forEach((f, i) => this._tone(f, 0.22, 'triangle', 0.16, null, i * 0.1));
  }

  playLose() {
    this._tone(330, 0.3, 'sawtooth', 0.11, 140);
  }
}
