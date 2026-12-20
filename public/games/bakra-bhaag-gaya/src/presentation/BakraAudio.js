// Procedural WebAudio sound effects for Bakra Bhaag Gaya!
export class BakraAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _tone(freq, dur, type = 'triangle', vol = 0.16, slideTo = null, delay = 0) {
    if (this.muted || !this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise(dur, vol = 0.12, delay = 0, highpass = 600) {
    if (this.muted || !this.ctx) return;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.45));
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'highpass';
    flt.frequency.value = highpass;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(flt);
    flt.connect(g);
    g.connect(this.ctx.destination);
    src.start(this.ctx.currentTime + delay);
  }

  /** Synthesized comic Pakistani goat "MEEEH!!" bleat with rapid vibrato wobble */
  _bleat(pitch = 330) {
    if (this.muted || !this.ctx) return;
    const t0 = this.ctx.currentTime;
    const dur = 0.34;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const flt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pitch * 1.08, t0);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.86, t0 + dur);

    lfo.frequency.value = 24;
    lfoGain.gain.value = 26;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    flt.type = 'bandpass';
    flt.frequency.value = pitch * 3.1;
    flt.Q.value = 2.4;

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.18, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(flt);
    flt.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t0);
    lfo.start(t0);
    osc.stop(t0 + dur + 0.02);
    lfo.stop(t0 + dur + 0.02);
  }

  fx(name, arg = 0) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    switch (name) {
      case 'lasso':
        this._tone(260, 0.16, 'sine', 0.14, 620);
        this._noise(0.12, 0.09, 0, 1500);
        break;
      case 'bleat':
        this._bleat(arg === 'vip' ? 255 : arg === 'turbo' ? 225 : 345);
        break;
      case 'yank':
        this._tone(220, 0.1, 'triangle', 0.16, 420);
        break;
      case 'snap':
        this._noise(0.14, 0.2, 0, 1800);
        this._tone(520, 0.16, 'sawtooth', 0.14, 150);
        break;
      case 'tied':
        this._tone(523, 0.11, 'triangle', 0.16, 659, 0);
        this._tone(659, 0.14, 'triangle', 0.17, 784, 0.08);
        this._tone(784, 0.18, 'triangle', 0.18, 1046, 0.16);
        break;
      case 'chara':
        this._noise(0.16, 0.1, 0, 1200);
        this._tone(440, 0.12, 'sine', 0.13, 660, 0.05);
        break;
      case 'charge':
        this._tone(175, 0.18, 'sawtooth', 0.15, 290, 0);
        this._tone(195, 0.22, 'sawtooth', 0.16, 360, 0.14);
        break;
      case 'bonk':
        this._tone(310, 0.16, 'square', 0.17, 90);
        this._tone(780, 0.14, 'sine', 0.12, 1120, 0.08);
        break;
      case 'sabzi':
        this._noise(0.18, 0.15, 0, 500);
        this._bleat(390);
        break;
      case 'hit':
        this._tone(180, 0.22, 'sawtooth', 0.2, 65);
        this._noise(0.14, 0.16, 0, 400);
        break;
      case 'fever':
        [440, 554, 659, 880, 1108].forEach((f, i) => this._tone(f, 0.15, 'triangle', 0.15, f * 1.04, i * 0.055));
        break;
      case 'win':
        [0, 0.14, 0.26, 0.42].forEach((d, i) => this._tone(i % 2 === 0 ? 115 : 175, 0.14, 'triangle', 0.24, 65, d));
        [523, 659, 784, 1046].forEach((f, i) => this._tone(f, 0.36, 'triangle', 0.16, f * 1.02, 0.08 + i * 0.07));
        break;
      case 'buy':
        this._tone(587, 0.1, 'sine', 0.16, 880, 0);
        this._tone(880, 0.14, 'sine', 0.16, 1174, 0.08);
        break;
      case 'poo':
        this._noise(0.16, 0.18, 0, 320);
        this._tone(240, 0.22, 'sawtooth', 0.15, 78);
        break;
      case 'poot':
        // Hilarious BOO BAKRA comic fart puff!
        this._tone(118, 0.28, 'sawtooth', 0.17, 62);
        this._noise(0.18, 0.09, 0.04, 480);
        break;
      case 'mask':
        this._tone(520, 0.1, 'sine', 0.15, 780, 0);
        this._tone(780, 0.14, 'sine', 0.15, 1040, 0.08);
        break;
      case 'juke':
        this._tone(340, 0.12, 'triangle', 0.14, 680);
        break;
      case 'rope_bonus':
        this._tone(660, 0.1, 'triangle', 0.15, 880, 0);
        this._tone(880, 0.16, 'triangle', 0.16, 1320, 0.08);
        break;
      case 'lose':
        [330, 294, 247, 196].forEach((f, i) => this._tone(f, 0.22, 'sawtooth', 0.11, f * 0.9, i * 0.11));
        break;
      default:
        this._tone(480, 0.07, 'sine', 0.1, 560);
    }
  }
}
