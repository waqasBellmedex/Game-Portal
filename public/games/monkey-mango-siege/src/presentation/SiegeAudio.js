/**
 * Procedural slapstick WebAudio synthesizer for Monkey Mango Siege.
 */
export class SiegeAudio {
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

  _noise(dur, cutoff = 1800, vol = 0.18) {
    const ctx = this._ctx();
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.3));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start();
  }

  playStretch() {
    this._tone(180, 0.08, 'triangle', 0.08, 260);
  }

  playLaunch() {
    this._tone(210, 0.16, 'triangle', 0.2, 620);
    this._noise(0.12, 2400, 0.1);
  }

  playSplit() {
    this._tone(520, 0.1, 'sine', 0.16, 980);
    this._tone(680, 0.1, 'sine', 0.14, 1240, 0.05);
  }

  playDash() {
    this._tone(340, 0.2, 'sawtooth', 0.14, 1100);
    this._noise(0.18, 3600, 0.16);
  }

  playHit(material) {
    if (material === 'clay') {
      this._tone(780, 0.09, 'triangle', 0.12, 320);
      this._noise(0.08, 3200, 0.12);
    } else if (material === 'stone') {
      this._tone(140, 0.12, 'square', 0.12, 70);
    } else {
      this._tone(240, 0.1, 'triangle', 0.14, 110);
      this._noise(0.08, 1600, 0.1);
    }
  }

  playExplosion() {
    this._tone(130, 0.34, 'sawtooth', 0.26, 36);
    this._noise(0.38, 1200, 0.28);
  }

  playMonkeyKO() {
    this._tone(560, 0.12, 'sine', 0.18, 920);
    this._tone(740, 0.18, 'triangle', 0.16, 420, 0.1);
  }

  playWin() {
    [523, 659, 784, 1047].forEach((f, i) => this._tone(f, 0.22, 'triangle', 0.16, null, i * 0.1));
  }

  playLose() {
    [392, 349, 294, 247].forEach((f, i) => this._tone(f, 0.2, 'sawtooth', 0.1, null, i * 0.11));
  }
}
