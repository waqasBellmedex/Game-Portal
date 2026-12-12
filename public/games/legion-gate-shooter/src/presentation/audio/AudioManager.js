/**
 * Procedural WebAudio SFX (`ASSET-SFX-001..009`, max 8 gunfire voices/sec) & dynamic music (`ASSET-MUS-001..003`).
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.sfxVolume = 1.0;
    this.musicVolume = 0.8;
    this.muted = false;
    this.unlocked = false;
    this.musicMode = "menu";
    this.musicTimer = 0;
    this.beatIndex = 0;
    this.lastShotTime = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    this.unlocked = true;
  }

  setSettings({ sfxVolume, musicVolume }) {
    if (typeof sfxVolume === "number") this.sfxVolume = sfxVolume;
    if (typeof musicVolume === "number") this.musicVolume = musicVolume;
  }

  setMuted(m) {
    this.muted = Boolean(m);
  }

  setMusicMode(mode) {
    if (this.musicMode !== mode) {
      this.musicMode = mode;
      this.beatIndex = 0;
    }
  }

  _tone({ type = "sine", f1 = 220, f2 = 110, dur = 0.12, gain = 0.16 }) {
    if (!this.ctx || !this.unlocked || this.muted || this.sfxVolume <= 0.01) return;
    const g = gain * this.sfxVolume;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + dur);
    env.gain.setValueAtTime(g, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(env);
    env.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playShot() {
    const nowMs = performance.now();
    if (nowMs - this.lastShotTime < 125) return; // Max ~8 gunfire voices/sec
    this.lastShotTime = nowMs;
    const p = 1 + (Math.random() * 2 - 1) * 0.05;
    this._tone({ type: "square", f1: 420 * p, f2: 140 * p, dur: 0.07, gain: 0.09 });
  }

  playGatePing(chargeRatio = 0) {
    const pitch = 620 + Math.min(1, chargeRatio) * 340;
    this._tone({ type: "sine", f1: pitch, f2: pitch * 1.15, dur: 0.06, gain: 0.08 });
  }

  playBlueGateChime() {
    this._tone({ type: "triangle", f1: 520, f2: 1040, dur: 0.22, gain: 0.22 });
  }

  playRedGateCrunch() {
    this._tone({ type: "sawtooth", f1: 210, f2: 75, dur: 0.2, gain: 0.2 });
  }

  playBarrelCrack() {
    this._tone({ type: "triangle", f1: 320, f2: 880, dur: 0.24, gain: 0.22 });
  }

  playEnemyPop(isAoE = false) {
    this._tone({
      type: isAoE ? "sawtooth" : "triangle",
      f1: isAoE ? 240 : 310,
      f2: 65,
      dur: isAoE ? 0.26 : 0.1,
      gain: isAoE ? 0.24 : 0.11,
    });
  }

  playBossSiren() {
    this._tone({ type: "sawtooth", f1: 180, f2: 390, dur: 0.45, gain: 0.22 });
  }

  playBossExplosion() {
    this._tone({ type: "sawtooth", f1: 180, f2: 38, dur: 0.55, gain: 0.3 });
  }

  playArmoryUpgrade() {
    this._tone({ type: "sine", f1: 740, f2: 1180, dur: 0.16, gain: 0.18 });
  }

  updateMusic(realDt) {
    if (!this.ctx || !this.unlocked || this.muted || this.musicVolume <= 0.01) return;
    const tempo = this.musicMode === "boss" ? 0.3 : this.musicMode === "combat" ? 0.42 : 0.65;
    this.musicTimer += realDt;
    if (this.musicTimer < tempo) return;
    this.musicTimer -= tempo;

    const g = 0.04 * this.musicVolume;
    const now = this.ctx.currentTime;
    const notes =
      this.musicMode === "boss"
        ? [98, 116.5, 130.8, 146.8, 98, 174.6]
        : this.musicMode === "combat"
        ? [110, 130.8, 164.8, 146.8]
        : [146.8, 196, 220, 174.6];
    const freq = notes[this.beatIndex % notes.length];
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
