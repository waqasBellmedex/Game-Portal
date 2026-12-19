/**
 * Synthesized WebAudio street café groove, kitchen SFX, street events, and Urdu formant callouts.
 * Zero external audio files — instant startup.
 */
export class CafeAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.noiseBuf = null;
    this.soundOn = true;
    this.musicOn = true;
    this.stepIdx = 0;
    this.nextBeat = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const c = new AC();
      this.ctx = c;
      this.master = c.createGain();
      const comp = c.createDynamicsCompressor();
      this.master.connect(comp).connect(c.destination);
      this.musicGain = c.createGain();
      this.musicGain.connect(this.master);

      const buf = c.createBuffer(1, Math.floor(c.sampleRate * 0.6), c.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.applyVolume();
    } catch {
      this.ctx = null;
    }
  }

  applyVolume() {
    if (!this.ctx) return;
    this.master.gain.value = !this.soundOn || document.hidden ? 0 : 0.78;
    this.musicGain.gain.value = this.musicOn ? 0.36 : 0;
  }

  setPrefs(soundOn, musicOn) {
    this.soundOn = !!soundOn;
    this.musicOn = !!musicOn;
    this.applyVolume();
  }

  tone(f1, f2, dur, gain, type = 'sine', when = 0, out = this.master) {
    if (!this.ctx || !this.soundOn) return;
    const c = this.ctx;
    const t = when || c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(freq, dur, gain, type = 'bandpass', when = 0, out = this.master, q = 1.4) {
    if (!this.ctx || !this.soundOn || !this.noiseBuf) return;
    const c = this.ctx;
    const t = when || c.currentTime;
    const src = c.createBufferSource();
    const flt = c.createBiquadFilter();
    const g = c.createGain();
    src.buffer = this.noiseBuf;
    flt.type = type;
    flt.frequency.value = freq;
    flt.Q.value = q;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(flt).connect(g).connect(out);
    src.start(t, Math.random() * 0.15);
    src.stop(t + dur + 0.02);
  }

  callout(kind) {
    if (!this.ctx || !this.soundOn) return;
    const c = this.ctx;
    const n = c.currentTime;
    const syl = (f0, f1, v, d, g, w) => {
      const osc = c.createOscillator();
      const env = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f0, w);
      osc.frequency.linearRampToValueAtTime(f1, w + d);
      env.gain.setValueAtTime(0.0001, w);
      env.gain.linearRampToValueAtTime(g, w + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, w + d);
      [1, 0.55, 0.25].forEach((amp, idx) => {
        const bp = c.createBiquadFilter();
        const kg = c.createGain();
        bp.type = 'bandpass';
        bp.Q.value = 8;
        bp.frequency.setValueAtTime(v[idx], w);
        kg.gain.value = amp * 2.4;
        osc.connect(bp).connect(kg).connect(env);
      });
      env.connect(this.master);
      osc.start(w);
      osc.stop(w + d + 0.02);
    };
    const A = [800, 1250, 2600];
    const I = [320, 2200, 3000];
    if (kind === 'chai') {
      this.noise(3400, 0.04, 0.18, 'highpass', n);
      syl(310, 360, A, 0.14, 0.24, n + 0.03);
      syl(360, 330, I, 0.16, 0.2, n + 0.15);
    } else if (kind === 'argue') {
      syl(185, 240, A, 0.18, 0.28, n);
      syl(220, 160, A, 0.18, 0.25, n + 0.2);
    } else if (kind === 'calm') {
      syl(330, 390, A, 0.16, 0.22, n);
    }
  }

  fx(kind) {
    if (!this.ctx || !this.soundOn) return;
    const t = this.ctx.currentTime;
    const note = (semi, dur, gain, type = 'triangle', when = t, base = 523) =>
      this.tone(base * Math.pow(2, semi / 12), base * Math.pow(2, semi / 12), dur, gain, type, when);

    if (kind === 'pour') {
      this.noise(1400, 0.22, 0.22, 'bandpass', t, this.master, 2.5);
      this.tone(360, 620, 0.18, 0.16, 'sine', t);
      this.callout('chai');
    } else if (kind === 'karak_pour') {
      this.noise(1800, 0.26, 0.24, 'bandpass', t, this.master, 2.8);
      [0, 4, 7, 12, 16].forEach((s, i) => note(s, 0.14, 0.18, 'triangle', t + i * 0.04));
      this.callout('chai');
    } else if (kind === 'sizzle') {
      this.noise(4200, 0.26, 0.22, 'highpass', t);
    } else if (kind === 'flip') {
      this.tone(240, 540, 0.14, 0.16, 'triangle', t);
      this.noise(2400, 0.1, 0.14, 'bandpass', t);
    } else if (kind === 'crispy_flip') {
      this.noise(4800, 0.16, 0.26, 'highpass', t);
      [4, 7, 12, 16].forEach((s, i) => note(s, 0.15, 0.18, 'triangle', t + i * 0.035));
    } else if (kind === 'ready') {
      note(7, 0.1, 0.16, 'triangle', t);
      note(12, 0.18, 0.18, 'triangle', t + 0.07);
    } else if (kind === 'tuck') {
      note(4, 0.08, 0.15, 'triangle', t);
      note(9, 0.14, 0.16, 'triangle', t + 0.06);
    } else if (kind === 'serve') {
      [0, 4, 7, 12].forEach((s, i) => note(s, 0.16, 0.18, 'triangle', t + i * 0.045));
    } else if (kind === 'sweep_coins') {
      [12, 16, 19, 24].forEach((s, i) => note(s, 0.11, 0.16, 'sine', t + i * 0.035));
    } else if (kind === 'plate_slide') {
      this.noise(2800, 0.22, 0.25, 'bandpass', t, this.master, 3.0);
      this.tone(680, 180, 0.22, 0.24, 'sawtooth', t);
    } else if (kind === 'table_slam') {
      this.tone(130, 42, 0.26, 0.55, 'sine', t);
      this.noise(650, 0.16, 0.35, 'lowpass', t);
      this.callout('argue');
    } else if (kind === 'clutch_save') {
      [0, 7, 12, 16, 19].forEach((s, i) => note(s, 0.26, 0.2, 'triangle', t + i * 0.055));
    } else if (kind === 'load_shedding') {
      this.tone(420, 58, 0.45, 0.32, 'sawtooth', t);
      this.noise(1600, 0.08, 0.22, 'bandpass', t);
    } else if (kind === 'office_rush') {
      // Classic Pakistani auto-rickshaw twin-honk!
      this.tone(465, 455, 0.14, 0.22, 'square', t);
      this.tone(585, 575, 0.14, 0.16, 'square', t);
      this.tone(465, 455, 0.2, 0.24, 'square', t + 0.2);
      this.tone(585, 575, 0.2, 0.16, 'square', t + 0.2);
    } else if (kind === 'chacha_lucky') {
      note(19, 0.28, 0.22, 'sine', t);
      note(24, 0.34, 0.22, 'sine', t + 0.11);
    } else if (kind === 'cricket_sixer') {
      this.noise(1100, 0.55, 0.32, 'bandpass', t, this.master, 0.8);
      [0, 4, 7, 12, 16].forEach((s, i) => note(s, 0.26, 0.22, 'sawtooth', t + i * 0.065));
    } else if (kind === 'barish') {
      this.noise(2400, 0.55, 0.24, 'bandpass', t, this.master, 0.7);
      this.tone(180, 95, 0.4, 0.2, 'sine', t);
    } else if (kind === 'cat_meow') {
      this.tone(540, 880, 0.16, 0.22, 'triangle', t);
      this.tone(880, 420, 0.22, 0.2, 'triangle', t + 0.15);
    } else if (kind === 'khata_alert') {
      note(0, 0.07, 0.18, 'square', t);
      note(3, 0.07, 0.18, 'square', t + 0.09);
      note(6, 0.09, 0.18, 'square', t + 0.18);
    } else if (kind === 'burn' || kind === 'walkout') {
      this.noise(900, 0.24, 0.28, 'lowpass', t);
      this.tone(260, 120, 0.28, 0.28, 'sawtooth', t);
    } else if (kind === 'argue') {
      this.callout('argue');
    } else if (kind === 'calm') {
      this.callout('calm');
      note(7, 0.16, 0.15, 'sine', t + 0.08);
    } else if (kind === 'tap') {
      this.tone(480, 600, 0.055, 0.12, 'triangle', t);
    } else if (kind === 'drop') {
      this.tone(220, 150, 0.12, 0.16, 'square', t);
    } else if (kind === 'buy') {
      [0, 7, 12].forEach((s, i) => note(s, 0.14, 0.18, 'triangle', t + i * 0.06));
    } else if (kind === 'win') {
      [0, 4, 7, 12, 9, 12, 16].forEach((s, i) => note(s, 0.3, 0.2, 'triangle', t + i * 0.095));
    } else if (kind === 'fail') {
      [7, 5, 3, 0].forEach((s, i) => note(s, 0.3, 0.2, 'triangle', t + i * 0.15, 262));
    }
  }

  tick(playing, paused, garam, blackout = false) {
    if (!this.ctx || !this.musicOn || !this.soundOn || this.ctx.state !== 'running' || paused) return;
    const c = this.ctx;
    const bpm = playing ? (garam || blackout ? 132 : 114) : 92;
    const stepDur = 60 / bpm / 4;
    if (this.nextBeat < c.currentTime) this.nextBeat = c.currentTime + 0.04;
    const sc = [0, 2, 4, 5, 7, 9, 11, 12];
    const root = blackout ? 246.9 : garam ? 329.6 : 293.7;
    const melBars = [
      '4.454.2.1.2.4...',
      '2.232.1.0.1.2...',
      '4.575.4.2.4.5...',
      '4.2.1.2.0.......',
    ];
    while (this.nextBeat < c.currentTime + 0.16) {
      const s = this.stepIdx % 16;
      const bar = Math.floor(this.stepIdx / 16) % 4;
      const w = this.nextBeat;
      if ('x.....x.x.....x.'[s] === 'x') this.tone(114, 62, 0.18, 0.5, 'sine', w, this.musicGain);
      if ('..x.x...x.x.x.xx'[s] === 'x') this.tone(380, 320, 0.06, 0.16, 'triangle', w, this.musicGain);
      if (s % 4 === 2) this.noise(6200, 0.025, 0.05, 'highpass', w, this.musicGain);
      const ch = melBars[bar][s];
      if (ch && ch !== '.') {
        const f = root * Math.pow(2, sc[Number(ch)] / 12);
        this.tone(f, f, 0.2, 0.14, 'triangle', w, this.musicGain);
      }
      this.stepIdx++;
      this.nextBeat += stepDur;
    }
  }
}
