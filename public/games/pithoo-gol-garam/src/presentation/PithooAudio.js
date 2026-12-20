// Procedural WebAudio sound effects for Pithoo Gol Garam! (Zero external audio files needed)
export class PithooAudio {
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

  fx(name, arg = 0) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    switch (name) {
      case 'throw':
        this._tone(420, 0.14, 'triangle', 0.16, 170);
        this._noise(0.09, 0.08, 0, 1400);
        break;
      case 'smash':
        this._noise(0.28, 0.22, 0, 750);
        [620, 480, 740, 390, 560].forEach((f, i) => this._tone(f, 0.11, 'square', 0.09, f * 0.65, i * 0.04));
        break;
      case 'pickup':
        this._tone(540, 0.09, 'sine', 0.15, 760);
        break;
      case 'stack': {
        const base = 360 + (arg || 1) * 65;
        this._tone(base, 0.12, 'triangle', 0.18, base * 1.18);
        this._noise(0.05, 0.08, 0, 1200);
        break;
      }
      case 'dodge':
        this._tone(320, 0.16, 'sine', 0.14, 580);
        this._noise(0.12, 0.09, 0, 1600);
        break;
      case 'slowmo':
        this._tone(210, 0.36, 'sine', 0.22, 75);
        this._tone(660, 0.18, 'triangle', 0.14, 990, 0.05);
        this._tone(880, 0.22, 'triangle', 0.14, 1320, 0.12);
        break;
      case 'hit':
        this._tone(190, 0.22, 'sawtooth', 0.2, 65);
        this._noise(0.15, 0.16, 0, 400);
        break;
      case 'aunty':
        this._noise(0.18, 0.18, 0, 2200);
        this._tone(780, 0.12, 'sawtooth', 0.13, 520, 0.06);
        this._tone(880, 0.18, 'sawtooth', 0.13, 460, 0.2);
        break;
      case 'rickshaw':
        // Double Pakistani Tuk-Tuk horn: Peep-Peep!
        this._tone(620, 0.13, 'sawtooth', 0.11, 610, 0);
        this._tone(465, 0.13, 'sawtooth', 0.08, 460, 0);
        this._tone(620, 0.16, 'sawtooth', 0.11, 600, 0.18);
        this._tone(465, 0.16, 'sawtooth', 0.08, 455, 0.18);
        break;
      case 'sheru':
        this._tone(460, 0.09, 'sawtooth', 0.13, 290, 0);
        this._tone(510, 0.11, 'sawtooth', 0.13, 270, 0.13);
        break;
      case 'garam':
        [440, 554, 659, 880, 1108].forEach((f, i) => this._tone(f, 0.15, 'triangle', 0.15, f * 1.05, i * 0.055));
        break;
      case 'win':
        // Festive Pakistani Dhol beat + triumphant chord!
        [0, 0.14, 0.26, 0.42].forEach((d, i) => this._tone(i % 2 === 0 ? 115 : 175, 0.14, 'triangle', 0.24, 65, d));
        [523, 659, 784, 1046].forEach((f, i) => this._tone(f, 0.38, 'triangle', 0.16, f * 1.02, 0.1 + i * 0.07));
        break;
      case 'buy':
        this._tone(587, 0.1, 'sine', 0.16, 880, 0);
        this._tone(880, 0.14, 'sine', 0.16, 1174, 0.08);
        break;
      case 'lose':
        [330, 294, 247, 196].forEach((f, i) => this._tone(f, 0.22, 'sawtooth', 0.11, f * 0.9, i * 0.11));
        break;
      default:
        this._tone(480, 0.07, 'sine', 0.1, 560);
    }
  }
}
