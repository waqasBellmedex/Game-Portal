import { getMagCapacityForLevel, validateLevelsData } from './SchemaValidator.js';

/**
 * Pure decoupled simulation engine for Bottle & Beast (v2).
 * Zero DOM / Three.js imports — fully testable under `node --test`.
 *
 * Key mechanics:
 * - Half courtyard + half incoming flying bottles starting Level 1 (speed ramps per wave)
 * - Destructible incoming Circular Saw (no rolling rail) — shoot to push back & crash
 * - Dragon Turtle in wide-open center lane — walks faster each wave, breathes fire when near
 * - Flying Oni lunge + extra cursed bottle tosses
 * - Coins + expensive magazine capacity progression
 */
export class BeastEngine {
  constructor(levelsData, rng = Math.random, magLevel = 0) {
    this.data = validateLevelsData(levelsData);
    this.config = this.data.config;
    this.slotsById = new Map(this.data.bottleSlots.map((s) => [s.id, s]));
    this.rng = typeof rng === 'function' ? rng : Math.random;

    this.magLevel = Math.max(0, Math.floor(Number.isFinite(magLevel) ? magLevel : 0));
    this.state = 'playing'; // 'playing' | 'wave_clear' | 'victory' | 'game_over'
    this.failReason = null; // 'hearts' | 'timeout' | null
    this.waveIndex = 0;
    this.score = 0;
    this.waveCoins = 0;
    this.hearts = this.config.maxHearts;
    this.ammo = this.magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.combo = 1;
    this.bottleStreak = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.invulnTimer = 0;
    this.elapsed = 0;
    this.timeLeft = 46;

    this.courtyardQuota = 5;
    this.courtyardShattered = 0;
    this.flyingQuota = 5;
    this.flyingShattered = 0;
    this.flyingSpawnTimer = 1.6;
    this.bottleRespawnQueue = [];
    this.bottles = [];
    this.thrownBottles = [];

    this.sawRemaining = 0;
    this.sawActive = null;
    this.sawRespawnTimer = 0;

    this.oniRemaining = 0;
    this.oniActive = null;
    this.oniRespawnTimer = 0;

    this.turtleRemaining = 0;
    this.turtleActive = null;
    this.turtleRespawnTimer = 0;

    this._nextEntityId = 1;
    this.loadWave(1, false);
  }

  get magSize() {
    return getMagCapacityForLevel(this.config, this.magLevel);
  }

  setMagLevel(nextLevel) {
    this.magLevel = Math.max(0, Math.min(this.config.magUpgradeCosts.length, Math.floor(nextLevel)));
    this.ammo = Math.min(this.magSize, this.ammo + this.config.magStep);
  }

  get totalWaves() {
    return this.data.waves.length;
  }

  get currentWave() {
    return this.data.waves[this.waveIndex];
  }

  get bottlesQuota() {
    return this.courtyardQuota + this.flyingQuota;
  }

  get bottlesShattered() {
    return this.courtyardShattered + this.flyingShattered;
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
    this.waveCoins = 0;
    this.hearts = this.config.maxHearts;
    this.ammo = this.magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.combo = 1;
    this.bottleStreak = 0;
    this.invulnTimer = 0;
    this.elapsed = 0;
    this.timeLeft = wave.timerSeconds;

    // Split quota into half courtyard + half incoming flying bottles!
    this.flyingQuota = Math.floor(wave.bottleQuota * wave.flyingBottleShare);
    this.courtyardQuota = Math.max(1, wave.bottleQuota - this.flyingQuota);
    this.courtyardShattered = 0;
    this.flyingShattered = 0;
    this.flyingSpawnTimer = this.flyingQuota > 0 ? Math.min(1.6, wave.flyingInterval * 0.6) : 999;

    this.bottles = [];
    this.bottleRespawnQueue = [];
    this.thrownBottles = [];

    const initialBottles = Math.min(wave.maxActiveBottles, this.courtyardQuota);
    for (let i = 0; i < initialBottles; i++) {
      this._spawnBottle(wave);
    }

    // Incoming destructible Circular Saw (no rolling rail)
    this.sawRemaining = wave.saw.enabled ? wave.saw.count : 0;
    this.sawActive = null;
    this.sawRespawnTimer = this.sawRemaining > 0 ? 1.0 : 0;

    // Flying Oni Head
    this.oniRemaining = wave.oni.enabled ? wave.oni.count : 0;
    this.oniActive = null;
    this.oniRespawnTimer = this.oniRemaining > 0 ? 0.7 : 0;

    // Dragon Turtle (wide-open center lane, breathes fire when near)
    this.turtleRemaining = wave.turtle.enabled ? wave.turtle.count : 0;
    this.turtleActive = null;
    this.turtleRespawnTimer = this.turtleRemaining > 0 ? 1.0 : 0;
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
      visible: true,
      showRatio: 1,
      stateTimer: Math.max(1.0, wave.greenVisibleSeconds * (0.75 + this.rng() * 0.45)),
    });
    return true;
  }

  _spawnFlyingBottle(wave, source = 'arch', laneOffset = 0, flightJitter = 0) {
    const fromOni = source === 'oni' && this.oniActive;
    const startX = (fromOni ? this.oniActive.x : 0) + laneOffset * 0.95;
    const startY = fromOni ? this.oniActive.y - 0.1 : 2.38 + Math.abs(laneOffset) * 0.15;
    const startZ = fromOni ? this.oniActive.z + 0.45 : -9.4;
    const targetX = laneOffset * 1.15 + (this.rng() - 0.5) * 0.25;
    const targetY = 1.62 + (this.rng() - 0.5) * 0.35;
    const targetZ = -0.35;
    const baseFlight = fromOni ? Math.max(1.38, wave.flyingFlightSeconds * 0.92) : wave.flyingFlightSeconds;
    const flightSeconds = Math.max(1.25, baseFlight + flightJitter);

    const tb = {
      id: this._nextEntityId++,
      source: fromOni ? 'oni' : 'arch',
      startX,
      startY,
      startZ,
      targetX,
      targetY,
      targetZ,
      x: startX,
      y: startY,
      z: startZ,
      age: 0,
      flightSeconds,
      spinX: 6.2 + this.rng() * 3.0,
      spinY: 3.5 + this.rng() * 2.5,
      spinZ: (this.rng() < 0.5 ? -1 : 1) * (4.8 + this.rng() * 2.4),
      progress: 0,
    };
    this.thrownBottles.push(tb);
    return tb;
  }

  _spawnFlyingVolley(wave, source = 'arch') {
    const flyingNeeded = Math.max(0, this.flyingQuota - this.flyingShattered);
    const room = Math.max(0, wave.maxFlyingBottles - this.thrownBottles.length);
    const count = Math.min(wave.volleySize, flyingNeeded, room);
    if (count <= 0) return [];
    const lanes = count === 1 ? [0] : count === 2 ? [-0.85, 0.85] : [-1.05, 0, 1.05];
    const spawned = [];
    for (let i = 0; i < count; i++) {
      // Tiny staggered arrival jitter so a 2-3 bottle volley feels organic and fair to snap-shoot!
      spawned.push(this._spawnFlyingBottle(wave, source, lanes[i], i * 0.16));
    }
    return spawned;
  }

  _spawnSaw(wave) {
    const side = (this.rng() - 0.5) * 1.8;
    this.sawActive = {
      id: this._nextEntityId++,
      x: side,
      y: 1.35 + (this.rng() - 0.5) * 0.45,
      baseY: 1.35 + (this.rng() - 0.5) * 0.4,
      z: wave.saw.startZ,
      startZ: wave.saw.startZ,
      attackZ: wave.saw.attackZ,
      hp: wave.saw.hp,
      maxHp: wave.saw.hp,
      phase: this.rng() * Math.PI * 2,
      spinAngle: 0,
      hitFlash: 0,
      knockbackTimer: 0,
    };
  }

  _spawnOni(wave) {
    const xOffset = (this.rng() - 0.5) * 1.4;
    this.oniActive = {
      id: this._nextEntityId++,
      x: wave.oni.isBoss ? 0 : xOffset,
      y: wave.oni.isBoss ? 2.55 : 2.45,
      z: wave.oni.startZ,
      startZ: wave.oni.startZ,
      attackZ: wave.oni.attackZ,
      hp: wave.oni.hp,
      maxHp: wave.oni.hp,
      phase: this.rng() * Math.PI * 2,
      hitFlash: 0,
      knockbackTimer: 0,
      laserIdleMax: wave.oni.laserIdleSeconds,
      laserReachMax: wave.oni.laserReachSeconds,
      timeSinceHit: 0,
      firingLaser: false,
      laserProgress: 0,
      throwTimer: wave.oni.throwEnabled ? Math.max(1.2, wave.oni.throwInterval * 0.65) : 999,
      windupRatio: 0,
      isBoss: wave.oni.isBoss,
    };
  }

  _spawnTurtle(wave) {
    // Strictly inside wide-open center corridor so Dragon Turtle NEVER hides behind pillars!
    const laneX = (this.rng() - 0.5) * 1.2;
    this.turtleActive = {
      id: this._nextEntityId++,
      x: laneX,
      y: 0,
      z: wave.turtle.startZ,
      startZ: wave.turtle.startZ,
      attackZ: wave.turtle.attackZ,
      fireIdleMax: wave.turtle.fireIdleSeconds,
      fireReachMax: wave.turtle.fireReachSeconds,
      timeSinceHit: 0,
      breathingFire: false,
      fireBeamProgress: 0,
      fireRatio: 0,
      hp: wave.turtle.hp,
      maxHp: wave.turtle.hp,
      waddlePhase: this.rng() * Math.PI * 2,
      hitFlash: 0,
      knockbackTimer: 0,
    };
  }

  _areObjectivesCleared() {
    return (
      this.courtyardShattered >= this.courtyardQuota &&
      this.flyingShattered >= this.flyingQuota &&
      this.sawRemaining === 0 &&
      this.sawActive === null &&
      this.oniRemaining === 0 &&
      this.oniActive === null &&
      this.turtleRemaining === 0 &&
      this.turtleActive === null
    );
  }

  _checkEndState() {
    if (this.state !== 'playing') return;
    // EC-4: Win takes strict precedence over timeout / zero hearts on same tick
    if (this._areObjectivesCleared()) {
      this.thrownBottles = [];
      const timeBonus = Math.floor(Math.max(0, this.timeLeft) * this.config.clearTimeBonusPerSec);
      const clearCoins = this.config.coins.levelClearBase + this.currentWave.wave * this.config.coins.levelClearPerWave;
      this.score += timeBonus;
      this.waveCoins += clearCoins;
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
    if (this.reloading || this.ammo >= this.magSize) return false;
    this.reloading = true;
    this.reloadTimer = this.config.reloadDuration;
    return true;
  }

  step(rawDt, paused = false) {
    const events = [];
    if (paused || this.state !== 'playing') return events;
    const dt = Number.isFinite(rawDt) ? Math.max(0, Math.min(0.1, rawDt)) : 0;
    if (dt === 0) return events;

    const wave = this.currentWave;
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    // Reload timer (EC-2 infinite reserve)
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.reloadTimer = 0;
        this.ammo = this.magSize;
        events.push({ type: 'reloaded' });
      }
    }

    // Peek-a-boo green courtyard bottles (show & hide cycles!)
    for (const b of this.bottles) {
      b.spawnAge += dt;
      b.bobPhase += dt * 2.4;
      b.stateTimer -= dt;
      if (b.visible) {
        b.showRatio = Math.min(1, b.showRatio + dt * 5.2);
        if (b.stateTimer <= 0) {
          b.visible = false;
          b.stateTimer = Math.max(0.65, wave.greenHiddenSeconds * (0.8 + this.rng() * 0.4));
        }
      } else {
        b.showRatio = Math.max(0, b.showRatio - dt * 6.0);
        if (b.stateTimer <= 0) {
          // Pop back up at a fresh free slot when available
          const occupied = new Set(this.bottles.filter((x) => x.id !== b.id).map((x) => x.slotId));
          const freeSlots = wave.allowedSlots.filter((id) => !occupied.has(id));
          if (freeSlots.length > 0) {
            const pick = freeSlots[Math.min(freeSlots.length - 1, Math.floor(this.rng() * freeSlots.length))];
            const slot = this.slotsById.get(pick);
            if (slot) {
              b.slotId = pick;
              b.x = slot.x;
              b.y = slot.y;
              b.z = slot.z;
              b.mount = slot.mount;
            }
          }
          b.visible = true;
          b.stateTimer = Math.max(1.1, wave.greenVisibleSeconds * (0.8 + this.rng() * 0.35));
        }
      }
    }
    const courtyardNeeded = Math.max(0, this.courtyardQuota - this.courtyardShattered - this.bottles.length);
    for (let i = this.bottleRespawnQueue.length - 1; i >= 0; i--) {
      this.bottleRespawnQueue[i] -= dt;
      if (this.bottleRespawnQueue[i] <= 0) {
        this.bottleRespawnQueue.splice(i, 1);
      }
    }
    while (
      this.bottles.length < wave.maxActiveBottles &&
      this.bottles.length + this.bottleRespawnQueue.length < courtyardNeeded
    ) {
      this._spawnBottle(wave);
    }
    if (this.bottles.length < wave.maxActiveBottles && courtyardNeeded > 0 && this.bottleRespawnQueue.length === 0) {
      this._spawnBottle(wave);
    } else if (
      this.bottles.length < wave.maxActiveBottles &&
      courtyardNeeded > 0 &&
      this.bottleRespawnQueue.length < courtyardNeeded
    ) {
      this._spawnBottle(wave);
    }

    // Incoming multi-bottle volleys from Level 1 onward (2-3 red bottles at once + longer break!)
    const flyingNeeded = Math.max(0, this.flyingQuota - this.flyingShattered);
    if (flyingNeeded > 0 && this.thrownBottles.length === 0) {
      this.flyingSpawnTimer -= dt;
      if (this.flyingSpawnTimer <= 0) {
        const src = this.oniActive && wave.oni.throwEnabled ? 'oni' : 'arch';
        const burst = this._spawnFlyingVolley(wave, src);
        this.flyingSpawnTimer = wave.flyingInterval;
        for (const tb of burst) {
          events.push({ type: 'flying_bottle_spawn', source: tb.source, bottleId: tb.id });
        }
      }
    }

    // Destructible incoming Circular Saw (flies straight toward player; shoot to push back & crash!)
    if (!this.sawActive && this.sawRemaining > 0) {
      this.sawRespawnTimer -= dt;
      if (this.sawRespawnTimer <= 0) {
        this._spawnSaw(wave);
        events.push({ type: 'saw_spawn' });
      }
    } else if (this.sawActive) {
      const s = this.sawActive;
      s.spinAngle += dt * (15 + wave.saw.flySpeed * 4);
      s.phase += dt * 1.9;
      if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - dt);
      const closeness = Math.max(0, Math.min(1, (s.z - s.startZ) / Math.max(0.5, s.attackZ - s.startZ)));
      s.x = Math.sin(s.phase) * (1.25 * (1 - closeness * 0.45));
      s.y = s.baseY + Math.cos(s.phase * 1.3) * 0.16;
      if (s.knockbackTimer > 0) {
        s.knockbackTimer = Math.max(0, s.knockbackTimer - dt);
      } else {
        s.z += wave.saw.flySpeed * dt;
      }
      if (s.z >= s.attackZ) {
        const hurt = this._applyPlayerDamage();
        s.z = s.startZ;
        s.knockbackTimer = 0.5;
        if (hurt) {
          events.push({ type: 'player_hit', source: 'saw' });
        }
      }
    }

    // Flying Oni Head lunge + extra cursed bottle tosses
    if (!this.oniActive && this.oniRemaining > 0) {
      this.oniRespawnTimer -= dt;
      if (this.oniRespawnTimer <= 0) {
        this._spawnOni(wave);
        events.push({ type: 'oni_spawn', isBoss: wave.oni.isBoss });
      }
    } else if (this.oniActive) {
      const o = this.oniActive;
      o.phase += dt * wave.oni.hoverSpeed;
      const closeness = Math.max(0, Math.min(1, (o.z - o.startZ) / Math.max(0.5, o.attackZ - o.startZ)));
      const swayX = (o.isBoss ? 1.35 : 1.15) * (1 - closeness * 0.55);
      o.x = Math.sin(o.phase) * swayX;
      o.y = (o.isBoss ? 2.55 : 2.42) + Math.sin(o.phase * 2.0) * 0.22 - closeness * 0.42;
      if (o.hitFlash > 0) o.hitFlash = Math.max(0, o.hitFlash - dt);

      if (o.knockbackTimer > 0) {
        o.knockbackTimer = Math.max(0, o.knockbackTimer - dt);
      } else {
        o.z += wave.oni.flySpeed * dt;
      }

      // Bonus cursed bottle toss when Oni is active & throw enabled
      if (wave.oni.throwEnabled && o.z < o.attackZ - 1.4 && this.thrownBottles.length < wave.maxFlyingBottles + 1) {
        o.throwTimer -= dt;
        o.windupRatio = o.throwTimer <= 0.48 ? Math.min(1, (0.48 - Math.max(0, o.throwTimer)) / 0.48) : 0;
        if (o.throwTimer <= 0) {
          const tb = this._spawnFlyingBottle(wave, 'oni');
          o.throwTimer = wave.oni.throwInterval;
          o.windupRatio = 0;
          events.push({ type: 'oni_throw', bottleId: tb.id });
        }
      } else {
        o.windupRatio = 0;
      }

      // Dual red eye laser threat if ignored for laserIdleMax (2.0s -> 1.5s)!
      // Hitting Oni immediately stops both lasers and resets the timer.
      if (!o.firingLaser) {
        o.timeSinceHit += dt;
        if (o.timeSinceHit >= o.laserIdleMax) {
          o.firingLaser = true;
          o.laserProgress = 0;
          events.push({ type: 'oni_laser_start' });
        }
      } else {
        o.laserProgress = Math.min(1, o.laserProgress + dt / Math.max(0.4, o.laserReachMax));
        if (o.laserProgress >= 1) {
          const hurt = this._applyPlayerDamage();
          o.firingLaser = false;
          o.laserProgress = 0;
          o.timeSinceHit = 0;
          if (hurt) {
            events.push({ type: 'player_hit', source: 'oni_laser' });
          }
        }
      }

      if (o.z >= o.attackZ) {
        const hurt = this._applyPlayerDamage();
        o.z = o.startZ;
        o.knockbackTimer = 0.55;
        o.throwTimer = Math.max(o.throwTimer, 1.5);
        o.windupRatio = 0;
        o.firingLaser = false;
        o.laserProgress = 0;
        o.timeSinceHit = 0;
        if (hurt) {
          events.push({ type: 'player_hit', source: 'oni' });
        }
      }
    }

    // Dragon Turtle (center lane, faster per wave, breathes fire when near!)
    if (!this.turtleActive && this.turtleRemaining > 0) {
      this.turtleRespawnTimer -= dt;
      if (this.turtleRespawnTimer <= 0) {
        this._spawnTurtle(wave);
        events.push({ type: 'turtle_spawn' });
      }
    } else if (this.turtleActive) {
      const t = this.turtleActive;
      t.waddlePhase += dt * (4.6 + wave.turtle.crawlSpeed * 3.5);
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);
      if (t.knockbackTimer > 0) {
        t.knockbackTimer = Math.max(0, t.knockbackTimer - dt);
      } else {
        t.z += wave.turtle.crawlSpeed * dt;
      }

      // Dragon breathes surging fire if ignored for fireIdleMax (2.0s -> 1.5s)!
      // Shooting him immediately stops the fire and resets the timer.
      if (!t.breathingFire) {
        t.timeSinceHit += dt;
        if (t.timeSinceHit >= t.fireIdleMax) {
          t.breathingFire = true;
          t.fireBeamProgress = 0;
          t.fireRatio = 0;
          events.push({ type: 'dragon_fire_start' });
        }
      } else {
        t.fireBeamProgress = Math.min(1, t.fireBeamProgress + dt / Math.max(0.4, t.fireReachMax));
        t.fireRatio = t.fireBeamProgress;
        if (t.fireBeamProgress >= 1) {
          const hurt = this._applyPlayerDamage();
          t.breathingFire = false;
          t.fireBeamProgress = 0;
          t.fireRatio = 0;
          t.timeSinceHit = 0;
          if (hurt) {
            events.push({ type: 'player_hit', source: 'dragon_fire' });
          }
        }
      }

      if (t.z >= t.attackZ) {
        const hurt = this._applyPlayerDamage();
        t.z = Math.max(t.startZ, t.startZ + 2.0);
        t.breathingFire = false;
        t.fireBeamProgress = 0;
        t.fireRatio = 0;
        t.timeSinceHit = 0;
        t.knockbackTimer = 0.45;
        if (hurt) {
          events.push({ type: 'player_hit', source: 'turtle' });
        }
      }
    }

    // Step in-flight incoming bottles along parabolic arc toward camera
    for (let i = this.thrownBottles.length - 1; i >= 0; i--) {
      const tb = this.thrownBottles[i];
      tb.age += dt;
      const p = Math.min(1, tb.age / tb.flightSeconds);
      tb.progress = p;
      tb.x = tb.startX + (tb.targetX - tb.startX) * p;
      tb.z = tb.startZ + (tb.targetZ - tb.startZ) * p;
      tb.y = tb.startY + (tb.targetY - tb.startY) * p + Math.sin(p * Math.PI) * 1.95;
      if (p >= 1) {
        this.thrownBottles.splice(i, 1);
        const hurt = this._applyPlayerDamage();
        events.push({ type: 'player_hit', source: 'thrown_bottle', damaged: hurt });
      }
    }

    // EC-6 safety: never leave courtyard quota impossible with zero bottles
    if (this.bottles.length === 0 && this.courtyardShattered < this.courtyardQuota) {
      this._spawnBottle(wave);
    }

    this._checkEndState();
    if (this.state !== 'playing') {
      this.thrownBottles = [];
      events.push({ type: this.state, reason: this.failReason, score: this.score, waveCoins: this.waveCoins });
    }
    return events;
  }

  /**
   * Resolves a shot against raycast candidates.
   * kind: 'thrown_bottle' | 'bottle' | 'saw' | 'oni' | 'turtle_face' | 'turtle_shell'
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
      } else if (Math.abs(h.distance - best.distance) <= 1e-4 && h.kind === 'thrown_bottle') {
        best = h;
      }
    }

    let result = { fired: true, outcome: 'miss', points: 0, coins: 0, ammoBonus: 0, combo: this.combo };

    if (!best) {
      this.combo = 1;
      this.bottleStreak = 0;
    } else if (best.kind === 'thrown_bottle') {
      const idx = this.thrownBottles.findIndex((tb) => tb.id === best.id);
      if (idx !== -1) {
        const tb = this.thrownBottles[idx];
        this.thrownBottles.splice(idx, 1);
        if (this.flyingShattered < this.flyingQuota) this.flyingShattered += 1;
        this.shotsHit += 1;
        this.bottleStreak += 1;
        const points = this.config.flyingBottleScore * this.combo;
        const coins = this.config.coins.flyingBottle;
        this.score += points;
        this.waveCoins += coins;
        this.combo = Math.min(this.config.maxCombo, this.combo + 1);
        let ammoBonus = 0;
        if (this.bottleStreak % this.config.streakAmmoEvery === 0 && this.config.streakAmmoBonus > 0) {
          const prev = this.ammo;
          this.ammo = Math.min(this.magSize, this.ammo + this.config.streakAmmoBonus);
          ammoBonus = this.ammo - prev;
        }
        result = {
          fired: true,
          outcome: 'thrown_bottle',
          bottleId: tb.id,
          points,
          coins,
          ammoBonus,
          combo: this.combo,
          position: { x: tb.x, y: tb.y, z: tb.z },
        };
      } else {
        this.combo = 1;
        this.bottleStreak = 0;
      }
    } else if (best.kind === 'bottle') {
      const idx = this.bottles.findIndex((b) => b.id === best.id && b.visible && b.showRatio > 0.25);
      if (idx !== -1) {
        const bottle = this.bottles[idx];
        this.bottles.splice(idx, 1);
        this.courtyardShattered += 1;
        this.shotsHit += 1;
        this.bottleStreak += 1;
        const points = this.config.bottleBaseScore * this.combo;
        const coins = this.config.coins.bottle;
        this.score += points;
        this.waveCoins += coins;
        this.combo = Math.min(this.config.maxCombo, this.combo + 1);
        let ammoBonus = 0;
        if (this.bottleStreak % this.config.streakAmmoEvery === 0 && this.config.streakAmmoBonus > 0) {
          const prev = this.ammo;
          this.ammo = Math.min(this.magSize, this.ammo + this.config.streakAmmoBonus);
          ammoBonus = this.ammo - prev;
        }
        const stillNeeded = this.courtyardQuota - this.courtyardShattered - this.bottles.length;
        if (stillNeeded > 0) {
          this.bottleRespawnQueue.push(this.config.bottleRespawnDelay);
        }
        result = {
          fired: true,
          outcome: 'bottle',
          bottleId: bottle.id,
          points,
          coins,
          ammoBonus,
          combo: this.combo,
          position: { x: bottle.x, y: bottle.y, z: bottle.z },
        };
      } else {
        this.combo = 1;
        this.bottleStreak = 0;
      }
    } else if (best.kind === 'saw' && this.sawActive) {
      const s = this.sawActive;
      this.shotsHit += 1;
      s.hp -= 1;
      s.hitFlash = 0.2;
      s.z = Math.max(s.startZ, s.z - this.currentWave.saw.knockback);
      s.knockbackTimer = 0.25;
      if (s.hp <= 0) {
        const points = this.config.sawCrashScore * this.combo;
        const coins = this.config.coins.saw;
        const pos = { x: s.x, y: s.y, z: s.z };
        this.score += points;
        this.waveCoins += coins;
        this.sawActive = null;
        this.sawRemaining = Math.max(0, this.sawRemaining - 1);
        this.sawRespawnTimer = this.currentWave.saw.respawnDelay;
        this.combo = Math.min(this.config.maxCombo, this.combo + 1);
        result = { fired: true, outcome: 'saw_crash', points, coins, ammoBonus: 0, combo: this.combo, position: pos };
      } else {
        const points = 45 * this.combo;
        this.score += points;
        result = {
          fired: true,
          outcome: 'saw_hit',
          hp: s.hp,
          maxHp: s.maxHp,
          points,
          coins: 0,
          ammoBonus: 0,
          combo: this.combo,
          position: { x: s.x, y: s.y, z: s.z },
        };
      }
    } else if (best.kind === 'oni' && this.oniActive) {
      const o = this.oniActive;
      this.shotsHit += 1;
      o.hp -= 1;
      o.hitFlash = 0.22;
      if (o.hp <= 0) {
        const points = this.config.oniBanishScore * this.combo;
        const coins = this.config.coins.oni;
        this.score += points;
        this.waveCoins += coins;
        const pos = { x: o.x, y: o.y, z: o.z };
        const isBoss = o.isBoss;
        this.oniActive = null;
        this.oniRemaining = Math.max(0, this.oniRemaining - 1);
        this.oniRespawnTimer = this.currentWave.oni.respawnDelay;
        this.combo = Math.min(this.config.maxCombo, this.combo + 1);
        result = { fired: true, outcome: 'oni_banish', isBoss, points, coins, ammoBonus: 0, combo: this.combo, position: pos };
      } else {
        const points = 55 * this.combo;
        this.score += points;
        // Stop Oni eye lasers immediately & reset idle timer on hit!
        o.firingLaser = false;
        o.laserProgress = 0;
        o.timeSinceHit = 0;
        o.z = Math.max(o.startZ, o.z - this.currentWave.oni.knockback);
        o.knockbackTimer = 0.24;
        result = {
          fired: true,
          outcome: 'oni_hit',
          hp: o.hp,
          maxHp: o.maxHp,
          points,
          coins: 0,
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
      // Shooting the Dragon pushes him back, STOPS fire breath immediately & resets idle timer!
      t.breathingFire = false;
      t.fireBeamProgress = 0;
      t.fireRatio = 0;
      t.timeSinceHit = 0;
      t.z = Math.max(t.startZ, t.z - this.currentWave.turtle.knockback * (isFace ? 1 : 0.45));
      t.knockbackTimer = isFace ? 0.3 : 0.16;
      if (t.hp <= 0) {
        const points = this.config.turtleBanishScore * this.combo;
        const coins = this.config.coins.turtle;
        this.score += points;
        this.waveCoins += coins;
        const pos = { x: t.x, y: t.y + 0.55, z: t.z };
        this.turtleActive = null;
        this.turtleRemaining = Math.max(0, this.turtleRemaining - 1);
        this.turtleRespawnTimer = this.currentWave.turtle.respawnDelay;
        this.combo = Math.min(this.config.maxCombo, this.combo + 1);
        result = { fired: true, outcome: 'turtle_banish', points, coins, ammoBonus: 0, combo: this.combo, position: pos };
      } else {
        const points = (isFace ? 65 : 25) * this.combo;
        this.score += points;
        result = {
          fired: true,
          outcome: isFace ? 'turtle_face' : 'turtle_shell',
          hp: t.hp,
          maxHp: t.maxHp,
          points,
          coins: 0,
          ammoBonus: 0,
          combo: this.combo,
          position: { x: t.x, y: t.y + 0.55, z: t.z },
        };
      }
    } else {
      this.combo = 1;
      this.bottleStreak = 0;
    }

    // EC-4: check win BEFORE auto-reload
    this._checkEndState();

    // EC-2: auto-reload if magazine hit 0 while playing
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
      waveCoins: this.waveCoins,
      hearts: this.hearts,
      maxHearts: this.config.maxHearts,
      ammo: this.ammo,
      magSize: this.magSize,
      magLevel: this.magLevel,
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - Math.max(0, this.reloadTimer) / this.config.reloadDuration : 0,
      combo: this.combo,
      bottleStreak: this.bottleStreak,
      timeLeft: this.timeLeft,
      timerSeconds: wave.timerSeconds,
      courtyardShattered: this.courtyardShattered,
      courtyardQuota: this.courtyardQuota,
      flyingShattered: this.flyingShattered,
      flyingQuota: this.flyingQuota,
      bottlesShattered: this.bottlesShattered,
      bottlesQuota: this.bottlesQuota,
      bottles: this.bottles.map((b) => ({ ...b })),
      thrownBottles: this.thrownBottles.map((tb) => ({ ...tb })),
      sawRemaining: this.sawRemaining,
      sawActive: this.sawActive ? { ...this.sawActive } : null,
      oniRemaining: this.oniRemaining,
      oniActive: this.oniActive ? { ...this.oniActive } : null,
      turtleRemaining: this.turtleRemaining,
      turtleActive: this.turtleActive ? { ...this.turtleActive } : null,
      invulnTimer: this.invulnTimer,
      accuracy: this.shotsFired > 0 ? Math.round((this.shotsHit / this.shotsFired) * 100) : 0,
    };
  }
}
