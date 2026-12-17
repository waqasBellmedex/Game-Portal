/**
 * Procedural WebAudio engine for Apex Drift: Touge 3D.
 * Synthesizes continuous JDM turbo engine hum, tire drift screech, and motorsport SFX.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.unlocked = false;
    this.engineRunning = false;

    this.masterGain = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;

    this.screechSource = null;
    this.screechFilter = null;
    this.screechWarmth = null;
    this.screechGain = null;
    this.driftHumOsc = null;
    this.driftHumGain = null;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.55;
      this.masterGain.connect(this.ctx.destination);
      this.unlocked = true;
      this._initContinuousLoops();
    } catch {
      // Audio unavailable
    }
  }

  _initContinuousLoops() {
    if (!this.ctx || this.engineRunning) return;
    const now = this.ctx.currentTime;

    // Smooth refined JDM inline-6 exhaust purr (warm triangle primary + soft filtered harmonic)
    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc1.type = 'triangle';
    this.engineOsc2.type = 'sine';
    this.engineOsc1.frequency.setValueAtTime(75, now);
    this.engineOsc2.frequency.setValueAtTime(150, now);

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.setValueAtTime(220, now);
    this.engineFilter.Q.setValueAtTime(1.1, now);

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.setValueAtTime(0.0001, now);

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc1.start(now);
    this.engineOsc2.start(now);

    // Smooth pink-filtered warm rubber-slide wash (zero harsh white-noise static)
    const bufLen = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.018) * 1.8));
    }
    this.screechSource = this.ctx.createBufferSource();
    this.screechSource.buffer = noiseBuf;
    this.screechSource.loop = true;

    this.screechFilter = this.ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.setValueAtTime(640, now);
    this.screechFilter.Q.setValueAtTime(1.35, now);

    // Warm lowpass ceiling removes all piercing harsh frequencies above 1150 Hz
    this.screechWarmth = this.ctx.createBiquadFilter();
    this.screechWarmth.type = 'lowpass';
    this.screechWarmth.frequency.setValueAtTime(1050, now);

    this.screechGain = this.ctx.createGain();
    this.screechGain.gain.setValueAtTime(0.0001, now);

    this.screechSource.connect(this.screechFilter);
    this.screechFilter.connect(this.screechWarmth);
    this.screechWarmth.connect(this.screechGain);
    this.screechGain.connect(this.masterGain);
    this.screechSource.start(now);

    // Subtle cool racing-slick tonal glide layer (warm low-mid rubber grip purr)
    this.driftHumOsc = this.ctx.createOscillator();
    this.driftHumOsc.type = 'triangle';
    this.driftHumOsc.frequency.setValueAtTime(290, now);
    this.driftHumGain = this.ctx.createGain();
    this.driftHumGain.gain.setValueAtTime(0.0001, now);
    this.driftHumOsc.connect(this.driftHumGain);
    this.driftHumGain.connect(this.masterGain);
    this.driftHumOsc.start(now);

    this.engineRunning = true;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.04);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  updateContinuous(active, speedRatio, slipRatio, isDrifting, isWet, isBoosting = false) {
    if (!this.engineRunning || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.driftHumGain.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }

    // Simulated 6-speed smooth sports transmission RPM curve (eliminates monotonous flat buzz)
    const clampedSpeed = Math.max(0, Math.min(1.8, speedRatio));
    const gearFloat = clampedSpeed * 4.2;
    const gearFrac = gearFloat - Math.floor(gearFloat);
    const rpmNorm = 0.35 + gearFrac * 0.65;
    const boostPitch = isBoosting ? 28 : 0;
    const baseFreq = 58 + rpmNorm * 66 + clampedSpeed * 22 + boostPitch;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.005, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(
      180 + rpmNorm * 240 + (isBoosting ? 240 : 0),
      now,
      0.08
    );
    this.engineGain.gain.setTargetAtTime(0.065 + rpmNorm * 0.03 + (isBoosting ? 0.025 : 0), now, 0.1);

    // Smooth, cool low-mid tire slide wash + subtle warm slick glide (never harsh)
    const washLevel = isDrifting ? Math.min(0.072, 0.022 + slipRatio * 0.052) : 0.0001;
    const washFreq = isWet ? 520 + slipRatio * 180 : 620 + slipRatio * 230;
    this.screechFilter.frequency.setTargetAtTime(washFreq, now, 0.08);
    this.screechFilter.Q.setTargetAtTime(isWet ? 1.0 : 1.45, now, 0.08);
    this.screechWarmth.frequency.setTargetAtTime(isWet ? 880 : 1080, now, 0.08);
    this.screechGain.gain.setTargetAtTime(washLevel, now, 0.11);

    const humLevel = isDrifting ? Math.min(0.022, 0.007 + slipRatio * 0.016) : 0.0001;
    this.driftHumOsc.frequency.setTargetAtTime(260 + slipRatio * 95, now, 0.09);
    this.driftHumGain.gain.setTargetAtTime(humLevel, now, 0.12);
  }

  _playTone(freqStart, freqEnd, duration, type = 'sine', peak = 0.22, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  playApexClip() {
    this._playTone(587.33, 880, 0.14, 'triangle', 0.24, 0);
    this._playTone(880, 1174.66, 0.22, 'sine', 0.22, 0.07);
  }

  playWallKiss() {
    this._playTone(740, 1480, 0.14, 'sine', 0.2, 0);
    this._playTone(1110, 1660, 0.18, 'triangle', 0.14, 0.05);
  }

  playMultiplierUp(mult) {
    const base = 440 + Math.min(5, mult) * 75;
    this._playTone(base, base * 1.25, 0.12, 'triangle', 0.18, 0);
  }

  playBankScore() {
    this._playTone(523.25, 659.25, 0.1, 'sine', 0.14, 0);
    this._playTone(659.25, 783.99, 0.14, 'sine', 0.14, 0.06);
  }

  playWallHit() {
    if (!this.ctx || this.muted) return;
    this._playTone(140, 42, 0.22, 'sawtooth', 0.34, 0);
    this._playTone(260, 80, 0.16, 'square', 0.18, 0);
  }

  playWin() {
    this._playTone(523.25, 523.25, 0.14, 'triangle', 0.24, 0);
    this._playTone(659.25, 659.25, 0.14, 'triangle', 0.24, 0.1);
    this._playTone(783.99, 783.99, 0.16, 'triangle', 0.26, 0.2);
    this._playTone(1046.5, 1046.5, 0.38, 'triangle', 0.28, 0.32);
  }

  playLose() {
    this._playTone(349.23, 293.66, 0.2, 'sawtooth', 0.2, 0);
    this._playTone(293.66, 196.0, 0.35, 'sawtooth', 0.22, 0.16);
  }

  playNitroBurst() {
    this._playTone(220, 620, 0.22, 'sawtooth', 0.22, 0);
    this._playTone(440, 1180, 0.26, 'triangle', 0.16, 0.04);
  }

  playClick() {
    this._playTone(680, 840, 0.05, 'sine', 0.12, 0);
  }
}
