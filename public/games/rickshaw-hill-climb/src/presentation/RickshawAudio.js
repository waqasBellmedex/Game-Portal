/**
 * Procedural WebAudio for Rickshaw Hill Climb (horn, coins, petrol glug, turbo, stunts, crash).
 */
export class RickshawAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._puttTimer = 0;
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

  _tone(freq, dur, type = 'sine', vol = 0.14, slideTo = null, delay = 0) {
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

  /** Subtle 2-stroke put-put engine pulse when gas is pressed. */
  tickEngine(dt, speed, gasOn) {
    if (this.muted || !gasOn) return;
    this._puttTimer -= dt;
    if (this._puttTimer <= 0) {
      const norm = Math.min(1, Math.abs(speed) / 520);
      this._puttTimer = 0.12 - norm * 0.065;
      this._tone(78 + norm * 65, 0.055, 'sawtooth', 0.04, 58 + norm * 40);
    }
  }

  playHorn() {
    // Classic South Asian double "PEEP-PEEP!" horn
    this._tone(540, 0.11, 'sawtooth', 0.15, 560, 0);
    this._tone(680, 0.11, 'triangle', 0.1, 700, 0);
    this._tone(540, 0.15, 'sawtooth', 0.15, 520, 0.14);
    this._tone(680, 0.15, 'triangle', 0.1, 660, 0.14);
  }

  playCoin() {
    this._tone(880, 0.07, 'sine', 0.12, 1320);
  }

  playFuel() {
    this._tone(320, 0.1, 'triangle', 0.16, 620, 0);
    this._tone(480, 0.12, 'triangle', 0.16, 860, 0.09);
  }

  playTurbo() {
    this._tone(260, 0.28, 'sawtooth', 0.15, 920);
  }

  playStunt() {
    [523, 659, 784, 1047].forEach((f, i) => this._tone(f, 0.15, 'triangle', 0.13, null, i * 0.06));
  }

  playBuy() {
    this._tone(660, 0.08, 'triangle', 0.15, 990);
  }

  playCrash() {
    this._tone(160, 0.28, 'sawtooth', 0.22, 48);
  }
}
