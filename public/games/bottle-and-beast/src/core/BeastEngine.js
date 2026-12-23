import { validateLevelsData } from './SchemaValidator.js';

/**
 * Pure decoupled simulation engine for Bottle & Beast.
 * Zero DOM / Three.js imports — fully testable under `node --test`.
 */
export class BeastEngine {
  constructor(levelsData, rng = Math.random) {
    this.data = validateLevelsData(levelsData);
    this.config = this.data.config;
    this.slotsById = new Map(this.data.bottleSlots.map((s) => [s.id, s]));
    this.rng = typeof rng === 'function' ? rng : Math.random;

    this.state = 'playing'; // 'playing' | 'wave_clear' | 'victory' | 'game_over'
    this.failReason = null; // 'hearts' | 'timeout' | null
    this.waveIndex = 0;
    this.score = 0;
    this.hearts = this.config.maxHearts;
    this.ammo = this.config.magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.combo = 1;
    this.bottleStreak = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.invulnTimer = 0;
    this.elapsed = 0;
    this.timeLeft = 50;

    this.bottlesShattered = 0;
    this.bottlesQuota = 1;
    this.bottleRespawnQueue = [];
    this.bottles = [];

    this.oniRemaining = 0;
    this.oniActive = null;
    this.oniRespawnTimer = 0;

    this.turtleRemaining = 0;
    this.turtleActive = null;
    this.turtleRespawnTimer = 0;

    this.saw = {
      enabled: false,
      x: 0,
      y: 0.45,
      z: -4.1,
      dir: 1,
      speed: 0,
      rangeX: 2.4,
      radius: 0.75,
      pauseTimer: 0,
      spinAngle: 0,
    };

    this._nextEntityId = 1;
    this.loadWave(1, false);
  }

  get totalWaves() {
    return this.data.waves.length;
  }

  get currentWave() {
    return this.data.waves[this.waveIndex];
  }

  loadWave(waveNumber, keepScore = false) {
    const clampedIdx = Math.max(0, Math.min(this.data.waves.length - 1, Math.floor(waveNumber) - 1));
    this.waveIndex = clampedIdx;
    const wave = this.data.waves[clampedIdx];

    this.state = 'playing';
    this.failReason = null;
    if (!keepScore) {
      this.score = 0;
      this.shotsFired = 0;
      this.shotsHit = 0;
    }
    this.hearts = this.config.maxHearts;
    this.ammo = this.config.magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.combo = 1;
    this.bottleStreak = 0;
    this.invulnTimer = 0;
    this.elapsed = 0;
    this.timeLeft = wave.timerSeconds;

    this.bottlesShattered = 0;
    this.bottlesQuota = wave.bottleQuota;
    this.bottles = [];
    this.bottleRespawnQueue = [];

    const initialBottles = Math.min(wave.maxActiveBottles, wave.bottleQuota);
    for (let i = 0; i < initialBottles; i++) {
      this._spawnBottle(wave);
    }

    this.saw = {
      enabled: wave.saw.enabled,
      x: -wave.saw.rangeX * 0.55,
      y: wave.saw.y,
      z: wave.saw.z,
      dir: 1,
      speed: wave.saw.speed,
      rangeX: wave.saw.rangeX,
      radius: wave.saw.radius,
      pauseTimer: 0,
      spinAngle: 0,
    };

    this.oniRemaining = wave.oni.count;
    this.oniActive = null;
    this.oniRespawnTimer = wave.oni.count > 0 ? 0.6 : 0;

    this.turtleRemaining = wave.turtle.count;
    this.turtleActive = null;
    this.turtleRespawnTimer = wave.turtle.count > 0 ? 1.1 : 0;
  }

  _spawnBottle(wave) {
    const occupied = new Set(this.bottles.map((b) => b.slotId));
    const freeSlots = wave.allowedSlots.filter((id) => !occupied.has(id));
    if (freeSlots.length === 0) return false;
    const pickIdx = Math.min(freeSlots.length - 1, Math.floor(this.rng() * freeSlots.length));
    const slotId = freeSlots[pickIdx];
    const slot = this.slotsById.get(slotId);
    if (!slot) return false;
    this.bottles.push({
      id: this._nextEntityId++,
      slotId,
      x: slot.x,
      y: slot.y,
      z: slot.z,
      mount: slot.mount,
      bobPhase: this.rng() * Math.PI * 2,
      spawnAge: 0,
    });
    return true;
  }

  _spawnOni(wave) {
    const xOffset = (this.rng() - 0.5) * 1.4;
    this.oniActive = {
      id: this._nextEntityId++,
      x: wave.oni.isBoss ? 0 : xOffset,
      y: wave.oni.isBoss ? 2.55 : 2.45,
      z: wave.oni.isBoss ? -8.6 : -9.0,
      hp: wave.oni.hp,
      maxHp: wave.oni.hp,
      chargeTimer: wave.oni.chargeSeconds,
      chargeMax: wave.oni.chargeSeconds,
      phase: this.rng() * Math.PI * 2,
      hitFlash: 0,
      isBoss: wave.oni.isBoss,
    };
  }

  _spawnTurtle(wave) {
    const side = this.rng() < 0.5 ? -1 : 1;
    this.turtleActive = {
      id: this._nextEntityId++,
      x: side * (1.25 + this.rng() * 0.55),
      y: 0,
      z: wave.turtle.startZ,
      startZ: wave.turtle.startZ,
      attackZ: wave.turtle.attackZ,
      hp: wave.turtle.hp,
      maxHp: wave.turtle.hp,
      waddlePhase: this.rng() * Math.PI * 2,
      hitFlash: 0,
      knockbackTimer: 0,
    };
  }

  _areObjectivesCleared() {
    return (
      this.bottlesShattered >= this.bottlesQuota &&
      this.oniRemaining === 0 &&
      this.oniActive === null &&
      this.turtleRemaining === 0 &&
      this.turtleActive === null
    );
  }

  _checkEndState() {
    if (this.state !== 'playing') return;
    // EC-4: Win takes strict precedence if final shot cleared the wave on the same tick as timeout/heart loss.
    if (this._areObjectivesCleared()) {
      const timeBonus = Math.floor(Math.max(0, this.timeLeft) * this.config.clearTimeBonusPerSec);
      this.score += timeBonus;
      if (this.waveIndex >= this.data.waves.length - 1) {
        this.state = 'victory';
      } else {
        this.state = 'wave_clear';
      }
      return;
    }
    if (this.hearts <= 0) {
      this.hearts = 0;
      this.state = 'game_over';
      this.failReason = 'hearts';
      return;
    }
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.state = 'game_over';
      this.failReason = 'timeout';
    }
  }

  _applyPlayerDamage() {
    if (this.invulnTimer > 0 || this.state !== 'playing') return false;
    this.hearts = Math.max(0, this.hearts - 1);
    this.combo = 1;
    this.bottleStreak = 0;
    this.invulnTimer = this.config.invulnerabilitySeconds;
    return true;
  }

  requestReload() {
    if (this.state !== 'playing') return false;
    if (this.reloading || this.ammo >= this.config.magSize) return false;
    this.reloading = true;
    this.reloadTimer = this.config.reloadDuration;
    return true;
  }

  /**
   * Advances simulation by dt seconds. No-op when paused or outside 'playing'.
   */
  step(rawDt, paused = false) {
    const events = [];
    if (paused || this.state !== 'playing') return events;
    const dt = Number.isFinite(rawDt) ? Math.max(0, Math.min(0.1, rawDt)) : 0;
    if (dt === 0) return events;

    const wave = this.currentWave;
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    // Reload timer (EC-2 infinite reserve prevents ammo deadlock)
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.reloadTimer = 0;
        this.ammo = this.config.magSize;
        events.push({ type: 'reloaded' });
      }
    }

    // Bottles bobbing + respawn queue
    for (const b of this.bottles) {
      b.spawnAge += dt;
      b.bobPhase += dt * 2.4;
    }
    const bottlesNeeded = Math.max(0, this.bottlesQuota - this.bottlesShattered - this.bottles.length);
    for (let i = this.bottleRespawnQueue.length - 1; i >= 0; i--) {
      this.bottleRespawnQueue[i] -= dt;
      if (this.bottleRespawnQueue[i] <= 0) {
        this.bottleRespawnQueue.splice(i, 1);
      }
    }
    while (
      this.bottles.length < wave.maxActiveBottles &&
      this.bottles.length + this.bottleRespawnQueue.length < bottlesNeeded
    ) {
      this.bottleRespawnQueue.push(this.config.bottleRespawnDelay);
    }
    if (this.bottles.length < wave.maxActiveBottles && this.bottleRespawnQueue.length === 0 && bottlesNeeded > 0) {
      this._spawnBottle(wave);
    } else if (
      this.bottles.length < wave.maxActiveBottles &&
      bottlesNeeded > 0 &&
      this.bottleRespawnQueue.length < bottlesNeeded
    ) {
      // Keep spawning safely when queue entries expire (EC-6)
      this._spawnBottle(wave);
    }

    // Spinning saw rail sweep
    if (this.saw.enabled) {
      this.saw.spinAngle += dt * (12 + wave.saw.speed * 2.2);
      if (this.saw.pauseTimer > 0) {
        this.saw.pauseTimer = Math.max(0, this.saw.pauseTimer - dt);
      } else {
        this.saw.x += this.saw.dir * this.saw.speed * dt;
        if (this.saw.x >= this.saw.rangeX) {
          this.saw.x = this.saw.rangeX;
          this.saw.dir = -1;
          this.saw.pauseTimer = this.config.sawPauseSeconds;
        } else if (this.saw.x <= -this.saw.rangeX) {
          this.saw.x = -this.saw.rangeX;
          this.saw.dir = 1;
          this.saw.pauseTimer = this.config.sawPauseSeconds;
        }
      }
    }

    // Oni Head hover + curse telegraph
    if (!this.oniActive && this.oniRemaining > 0) {
      this.oniRespawnTimer -= dt;
      if (this.oniRespawnTimer <= 0) {
        this._spawnOni(wave);
        events.push({ type: 'oni_spawn', isBoss: wave.oni.isBoss });
      }
    } else if (this.oniActive) {
      const o = this.oniActive;
      o.phase += dt * wave.oni.hoverSpeed;
      o.x = Math.sin(o.phase) * (o.isBoss ? 1.55 : 1.35);
      o.y = (o.isBoss ? 2.65 : 2.5) + Math.sin(o.phase * 2.0) * 0.28;
      if (o.hitFlash > 0) o.hitFlash = Math.max(0, o.hitFlash - dt);
      o.chargeTimer -= dt;
      if (o.chargeTimer <= 0) {
        const hurt = this._applyPlayerDamage();
        o.chargeTimer = o.chargeMax;
        if (hurt) {
          events.push({ type: 'player_hit', source: 'oni' });
        }
      }
    }

    // Dragon Turtle advance + bite
    if (!this.turtleActive && this.turtleRemaining > 0) {
      this.turtleRespawnTimer -= dt;
      if (this.turtleRespawnTimer <= 0) {
        this._spawnTurtle(wave);
        events.push({ type: 'turtle_spawn' });
      }
    } else if (this.turtleActive) {
      const t = this.turtleActive;
      t.waddlePhase += dt * (4.2 + wave.turtle.crawlSpeed * 3);
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);
      if (t.knockbackTimer > 0) {
        t.knockbackTimer = Math.max(0, t.knockbackTimer - dt);
      } else {
        t.z += wave.turtle.crawlSpeed * dt;
      }
      if (t.z >= t.attackZ) {
        const hurt = this._applyPlayerDamage();
        t.z = Math.max(t.startZ, t.attackZ - wave.turtle.knockback * 1.9);
        t.knockbackTimer = 0.45;
        if (hurt) {
          events.push({ type: 'player_hit', source: 'turtle' });
        }
      }
    }

    // Safety EC-6 check: if quota still needs bottles and none active/queued, spawn immediately
    if (this.bottles.length === 0 && this.bottlesShattered < this.bottlesQuota) {
      this._spawnBottle(wave);
    }

    this._checkEndState();
    if (this.state !== 'playing') {
      events.push({ type: this.state, reason: this.failReason, score: this.score });
    }
    return events;
  }

  /**
   * Resolves a shot against an array of raycast hit candidates.
   * Each candidate: { kind: 'saw' | 'bottle' | 'oni' | 'turtle_face' | 'turtle_shell', id?: number, distance: number }
   * Enforces EC-1 (saw blocker precedence by distance), EC-2 (auto-reload), EC-3 (input locks), EC-4 (win precedence).
   */
  fire(hitCandidates = [], paused = false) {
    if (paused || this.state !== 'playing' || this.reloading) {
      return { fired: false, outcome: 'locked' };
    }
    if (this.ammo <= 0) {
      this.requestReload();
      return { fired: false, outcome: 'reloading' };
    }

    this.ammo -= 1;
    this.shotsFired += 1;

    const list = Array.isArray(hitCandidates) ? hitCandidates : [];
    let best = null;
    for (const h of list) {
      if (!h || typeof h.distance !== 'number' || !Number.isFinite(h.distance) || h.distance < 0) continue;
      if (!best || h.distance < best.distance - 1e-4) {
        best = h;
      } else if (Math.abs(h.distance - best.distance) <= 1e-4 && h.kind === 'saw') {
        // EC-1: on exact tie, saw blocker wins
        best = h;
      }
    }

    let result = { fired: true, outcome: 'miss', points: 0, ammoBonus: 0, combo: this.combo };

    if (!best) {
      this.combo = 1;
      this.bottleStreak = 0;
    } else if (best.kind === 'saw') {
      // EC-1: bullet ricochets off circular saw blade
      this.combo = 1;
      this.bottleStreak = 0;
      result = { fired: true, outcome: 'ricochet', points: 0, ammoBonus: 0, combo: 1 };
    } else if (best.kind === 'bottle') {
      const idx = this.bottles.findIndex((b) => b.id === best.id);
      if (idx !== -1) {
        const bottle = this.bottles[idx];
        this.bottles.splice(idx, 1);
        this.bottlesShattered += 1;
        this.shotsHit += 1;
        this.bottleStreak += 1;
        const points = this.config.bottleBaseScore * this.combo;
        this.score += points;
        this.combo = Math.min(this.config.maxCombo, this.combo + 1);
        let ammoBonus = 0;
        if (this.bottleStreak % this.config.streakAmmoEvery === 0 && this.config.streakAmmoBonus > 0) {
          const prevAmmo = this.ammo;
          this.ammo = Math.min(this.config.magSize, this.ammo + this.config.streakAmmoBonus);
          ammoBonus = this.ammo - prevAmmo;
        }
        // Queue replacement bottle immediately if more are needed
        const stillNeeded = this.bottlesQuota - this.bottlesShattered - this.bottles.length;
        if (stillNeeded > 0) {
          this.bottleRespawnQueue.push(this.config.bottleRespawnDelay);
        }
        result = {
          fired: true,
          outcome: 'bottle',
          bottleId: bottle.id,
          points,
          ammoBonus,
          combo: this.combo,
          position: { x: bottle.x, y: bottle.y, z: bottle.z },
        };
      } else {
        this.combo = 1;
        this.bottleStreak = 0;
      }
    } else if (best.kind === 'oni' && this.oniActive) {
      const o = this.oniActive;
      this.shotsHit += 1;
      o.hp -= 1;
      o.hitFlash = 0.22;
      if (o.hp <= 0) {
        const points = this.config.oniBanishScore * this.combo;
        this.score += points;
        const pos = { x: o.x, y: o.y, z: o.z };
        const isBoss = o.isBoss;
        this.oniActive = null;
        this.oniRemaining = Math.max(0, this.oniRemaining - 1);
        this.oniRespawnTimer = this.currentWave.oni.respawnDelay; // EC-7 fair respawn delay
        this.combo = Math.min(this.config.maxCombo, this.combo + 1);
        result = { fired: true, outcome: 'oni_banish', isBoss, points, ammoBonus: 0, combo: this.combo, position: pos };
      } else {
        const points = 50 * this.combo;
        this.score += points;
        // Delay curse slightly when stunned
        o.chargeTimer = Math.min(o.chargeMax, o.chargeTimer + 0.35);
        result = {
          fired: true,
          outcome: 'oni_hit',
          hp: o.hp,
          maxHp: o.maxHp,
          points,
          ammoBonus: 0,
          combo: this.combo,
          position: { x: o.x, y: o.y, z: o.z },
        };
      }
    } else if ((best.kind === 'turtle_face' || best.kind === 'turtle_shell') && this.turtleActive) {
      const t = this.turtleActive;
      this.shotsHit += 1;
      const isFace = best.kind === 'turtle_face';
      const dmg = isFace ? 1 : 0.5;
      t.hp -= dmg;
      t.hitFlash = 0.2;
      if (isFace) {
        t.z = Math.max(t.startZ, t.z - this.currentWave.turtle.knockback);
        t.knockbackTimer = 0.28;
      }
      if (t.hp <= 0) {
        const points = this.config.turtleBanishScore * this.combo;
        this.score += points;
        const pos = { x: t.x, y: t.y + 0.45, z: t.z };
        this.turtleActive = null;
        this.turtleRemaining = Math.max(0, this.turtleRemaining - 1);
        this.turtleRespawnTimer = this.currentWave.turtle.respawnDelay; // EC-7 fair respawn delay
        this.combo = Math.min(this.config.maxCombo, this.combo + 1);
        result = { fired: true, outcome: 'turtle_banish', points, ammoBonus: 0, combo: this.combo, position: pos };
      } else {
        const points = (isFace ? 60 : 25) * this.combo;
        this.score += points;
        result = {
          fired: true,
          outcome: isFace ? 'turtle_face' : 'turtle_shell',
          hp: t.hp,
          maxHp: t.maxHp,
          points,
          ammoBonus: 0,
          combo: this.combo,
          position: { x: t.x, y: t.y + 0.45, z: t.z },
        };
      }
    } else {
      this.combo = 1;
      this.bottleStreak = 0;
    }

    // EC-4: Check win BEFORE auto-reload edge or end state
    this._checkEndState();

    // EC-2: Auto-reload if magazine hit 0 while still playing
    if (this.state === 'playing' && this.ammo === 0 && !this.reloading) {
      this.reloading = true;
      this.reloadTimer = this.config.reloadDuration;
      result.autoReload = true;
    }

    result.state = this.state;
    result.ammo = this.ammo;
    result.score = this.score;
    return result;
  }

  getSnapshot() {
    const wave = this.currentWave;
    return {
      state: this.state,
      failReason: this.failReason,
      wave: wave.wave,
      totalWaves: this.totalWaves,
      waveTitle: wave.title,
      score: this.score,
      hearts: this.hearts,
      maxHearts: this.config.maxHearts,
      ammo: this.ammo,
      magSize: this.config.magSize,
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - Math.max(0, this.reloadTimer) / this.config.reloadDuration : 0,
      combo: this.combo,
      bottleStreak: this.bottleStreak,
      timeLeft: this.timeLeft,
      timerSeconds: wave.timerSeconds,
      bottlesShattered: this.bottlesShattered,
      bottlesQuota: this.bottlesQuota,
      bottles: this.bottles.map((b) => ({ ...b })),
      saw: { ...this.saw },
      oniRemaining: this.oniRemaining,
      oniActive: this.oniActive ? { ...this.oniActive } : null,
      turtleRemaining: this.turtleRemaining,
      turtleActive: this.turtleActive ? { ...this.turtleActive } : null,
      invulnTimer: this.invulnTimer,
      accuracy: this.shotsFired > 0 ? Math.round((this.shotsHit / this.shotsFired) * 100) : 0,
    };
  }
}
