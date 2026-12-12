/**
 * Procedural WebAudio SFX pool (ASSET-SFX-001..009) & dynamic music loops (ASSET-MUS-001..003).
 * Unlocks cleanly on first pointer/key gesture with zero browser autoplay errors.
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.sfxVolume = 1.0;
    this.musicVolume = 0.8;
    this.muted = false;
    this.unlocked = false;
    this.musicMode = "menu"; // "menu" | "combat" | "boss"
    this.musicTimer = 0;
    this.beatIndex = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
  }

  setSettings({ sfxVolume, musicVolume }) {
    if (typeof sfxVolume === "number") this.sfxVolume = sfxVolume;
    if (typeof musicVolume === "number") this.musicVolume = musicVolume;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  setMusicMode(mode) {
    if (this.musicMode !== mode) {
      this.musicMode = mode;
      this.beatIndex = 0;
    }
  }

  _pitchJitter(spread = 0.06) {
    return 1 + (Math.random() * 2 - 1) * spread;
  }

  _gain(base = 0.25) {
    if (!this.ctx || !this.unlocked || this.muted || this.sfxVolume <= 0.01) return 0;
    return base * this.sfxVolume;
  }

  _playTone({ type = "sine", freqStart = 220, freqEnd = 110, duration = 0.14, gain = 0.2 }) {
    const g = this._gain(gain);
    if (g <= 0) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    env.gain.setValueAtTime(g, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(env);
    env.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playWhoosh(isCurved = false, isEmber = false) {
    const p = this._pitchJitter(0.06);
    if (isEmber) {
      this._playTone({ type: "sawtooth", freqStart: 540 * p, freqEnd: 170 * p, duration: 0.22, gain: 0.24 });
      return;
    }
    this._playTone({
      type: isCurved ? "triangle" : "sine",
      freqStart: (isCurved ? 460 : 620) * p,
      freqEnd: (isCurved ? 150 : 210) * p,
      duration: isCurved ? 0.17 : 0.11,
      gain: 0.18,
    });
  }

  playWoodHit() {
    const p = this._pitchJitter(0.06);
    this._playTone({ type: "triangle", freqStart: 195 * p, freqEnd: 72 * p, duration: 0.12, gain: 0.28 });
  }

  playIronClang() {
    const p = this._pitchJitter(0.06);
    this._playTone({ type: "square", freqStart: 1180 * p, freqEnd: 520 * p, duration: 0.22, gain: 0.22 });
    this._playTone({ type: "triangle", freqStart: 1720 * p, freqEnd: 940 * p, duration: 0.18, gain: 0.15 });
  }

  playGemChime() {
    const p = this._pitchJitter(0.04);
    this._playTone({ type: "sine", freqStart: 880 * p, freqEnd: 1320 * p, duration: 0.18, gain: 0.2 });
  }

  playEmberImpact() {
    const p = this._pitchJitter(0.05);
    this._playTone({ type: "sawtooth", freqStart: 320 * p, freqEnd: 58 * p, duration: 0.28, gain: 0.3 });
  }

  playShieldShatter() {
    this._playTone({ type: "sawtooth", freqStart: 220, freqEnd: 42, duration: 0.42, gain: 0.35 });
    this._playTone({ type: "square", freqStart: 640, freqEnd: 120, duration: 0.25, gain: 0.2 });
  }

  playSealCrack() {
    this._playTone({ type: "sawtooth", freqStart: 360, freqEnd: 95, duration: 0.24, gain: 0.28 });
  }

  playSwordDrawWarning() {
    this._playTone({ type: "triangle", freqStart: 920, freqEnd: 1850, duration: 0.28, gain: 0.2 });
  }

  updateMusic(realDt) {
    if (!this.ctx || !this.unlocked || this.muted || this.musicVolume <= 0.01) return;
    const tempo = this.musicMode === "boss" ? 0.32 : this.musicMode === "combat" ? 0.45 : 0.72;
    this.musicTimer += realDt;
    if (this.musicTimer < tempo) return;
    this.musicTimer -= tempo;

    const g = 0.045 * this.musicVolume;
    const now = this.ctx.currentTime;
    const scale =
      this.musicMode === "boss"
        ? [110, 130.8, 146.8, 164.8, 110, 196]
        : this.musicMode === "combat"
        ? [98, 110, 146.8, 130.8]
        : [146.8, 174.6, 220, 196];
    const freq = scale[this.beatIndex % scale.length];
    this.beatIndex++;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = this.musicMode === "menu" ? "triangle" : "sine";
    osc.frequency.setValueAtTime(freq, now);
    env.gain.setValueAtTime(g, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + tempo * 0.85);
    osc.connect(env);
    env.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + tempo * 0.9);
  }
}
