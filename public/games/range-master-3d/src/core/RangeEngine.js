export const RELOAD_DURATION = 0.8;

/**
 * Validates and normalizes persisted save data; falls back safely on corrupt input.
 * @param {unknown} raw
 * @param {number} totalLevels
 */
export function sanitizeSave(raw, totalLevels) {
  const maxLvl = Math.max(1, totalLevels);
  const fallback = { version: 1, round: 1, maxUnlockedRound: 1, bestScore: 0, muted: false, stars: {} };
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = /** @type {Record<string, unknown>} */ (raw);
  const round =
    typeof obj.round === 'number' && Number.isInteger(obj.round) && obj.round >= 1
      ? Math.min(maxLvl, obj.round)
      : 1;
  const rawMax =
    typeof obj.maxUnlockedRound === 'number' &&
    Number.isInteger(obj.maxUnlockedRound) &&
    obj.maxUnlockedRound >= 1
      ? Math.min(maxLvl, obj.maxUnlockedRound)
      : round;
  const maxUnlockedRound = Math.max(round, rawMax);
  const bestScore =
    typeof obj.bestScore === 'number' && Number.isFinite(obj.bestScore) && obj.bestScore >= 0
      ? Math.floor(obj.bestScore)
      : 0;
  const muted = typeof obj.muted === 'boolean' ? obj.muted : false;
  /** @type {Record<string, number>} */
  const stars = {};
  if (obj.stars && typeof obj.stars === 'object') {
    for (const [k, v] of Object.entries(/** @type {Record<string, unknown>} */ (obj.stars))) {
      const rNum = Number(k);
      if (Number.isInteger(rNum) && rNum >= 1 && rNum <= maxLvl && typeof v === 'number' && v >= 1 && v <= 3) {
        stars[String(rNum)] = Math.floor(v);
      }
    }
  }
  return { version: 1, round, maxUnlockedRound, bestScore, muted, stars };
}

/**
 * Pure decoupled FPS shooting gallery state & target-motion engine.
 */
export class RangeEngine {
  /**
   * @param {Array<any>} levels
   * @param {unknown} [savedState]
   */
  constructor(levels, savedState = null) {
    if (!Array.isArray(levels) || levels.length === 0) {
      throw new Error('RangeEngine requires at least 1 level');
    }
    this.levels = levels;
    const save = sanitizeSave(savedState, levels.length);
    this.bestScore = save.bestScore;
    this.muted = save.muted;
    this.maxUnlockedRound = save.maxUnlockedRound;
    this.stars = { ...save.stars };
    this.currentRoundIndex = save.round - 1;

    this.score = 0;
    this.streak = 0;
    this.laserTimer = 0;
    this.slowMoTimer = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.lastRoundStars = 0;
    this.lastPerfectClear = false;
    this.magAmmo = 6;
    this.reserveAmmo = 6;
    this.reloadTimer = 0;
    this.status = 'playing'; // 'playing' | 'won' | 'lost'
    this.loseReason = null;

    this.wheelSpinAngle = 0;
    this.wheelSpeed = 0;
    this.wheelReverseTimer = 0;
    this.targets = [];

    this.loadRound(save.round, false);
  }

  get currentLevel() {
    return this.levels[this.currentRoundIndex];
  }

  get remainingRequiredTargets() {
    let n = 0;
    for (const t of this.targets) {
      if (!t.destroyed && t.kind !== 'danger') n++;
    }
    return n;
  }

  loadRound(roundNum, preserveScore = false) {
    const idx = Math.max(0, Math.min(this.levels.length - 1, roundNum - 1));
    this.currentRoundIndex = idx;
    const lvl = this.currentLevel;

    if (!preserveScore) this.score = 0;
    this.streak = 0;
    this.laserTimer = 0;
    this.slowMoTimer = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.lastRoundStars = 0;
    this.lastPerfectClear = false;
    this.magAmmo = lvl.magSize;
    this.reserveAmmo = lvl.reserveAmmo;
    this.reloadTimer = 0;
    this.status = 'playing';
    this.loseReason = null;

    this.wheelSpinAngle = 0;
    this.wheelSpeed = lvl.wheel ? lvl.wheel.spinSpeed : 0;
    this.wheelReverseTimer = 0;

    this.targets = lvl.targets.map((t) => ({
      ...t,
      destroyed: false,
      baseAngle: t.wheelAngle || 0,
    }));
  }

  manualReload() {
    if (
      this.status !== 'playing' ||
      this.reloadTimer > 0 ||
      this.magAmmo >= this.currentLevel.magSize ||
      this.reserveAmmo <= 0
    ) {
      return false;
    }
    this.reloadTimer = RELOAD_DURATION;
    return true;
  }

  step(dt) {
    if (this.status !== 'playing') return { reloaded: false };
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    const lvl = this.currentLevel;

    let reloaded = false;
    if (this.laserTimer > 0) this.laserTimer = Math.max(0, this.laserTimer - clampedDt);
    if (this.slowMoTimer > 0) this.slowMoTimer = Math.max(0, this.slowMoTimer - clampedDt);
    const motionDt = this.slowMoTimer > 0 ? clampedDt * 0.5 : clampedDt;

    if (this.reloadTimer > 0) {
      this.reloadTimer -= clampedDt;
      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0;
        const needed = lvl.magSize - this.magAmmo;
        const take = Math.min(needed, this.reserveAmmo);
        this.magAmmo += take;
        this.reserveAmmo -= take;
        reloaded = true;
      }
    }

    // Update wheel rotation
    if (lvl.wheel) {
      this.wheelSpinAngle += this.wheelSpeed * motionDt;
      if (lvl.wheel.reverseEverySec > 0) {
        this.wheelReverseTimer += motionDt;
        if (this.wheelReverseTimer >= lvl.wheel.reverseEverySec) {
          this.wheelReverseTimer = 0;
          this.wheelSpeed = -this.wheelSpeed;
        }
      }
    }

    // Update target world positions
    for (const t of this.targets) {
      if (t.destroyed) continue;
      if (t.motion === 'rail') {
        t.x += t.speed * motionDt;
        if (t.x > t.rangeX) {
          t.x = t.rangeX;
          t.speed = -Math.abs(t.speed);
        } else if (t.x < -t.rangeX) {
          t.x = -t.rangeX;
          t.speed = Math.abs(t.speed);
        }
      } else if (t.motion === 'wheel' && lvl.wheel) {
        const a = t.baseAngle + this.wheelSpinAngle;
        t.x = lvl.wheel.x + Math.cos(a) * t.wheelRadius;
        t.y = lvl.wheel.y + Math.sin(a) * t.wheelRadius;
        t.z = lvl.wheel.z;
      }
    }

    return { reloaded };
  }

  /**
   * Fires 1 shot; `hitTargetId` is resolved by the 3D raycaster or null if missed.
   * @param {number | null} hitTargetId
   */
  fireShot(hitTargetId = null) {
    if (this.status !== 'playing' || this.reloadTimer > 0 || this.magAmmo <= 0) {
      return { fired: false, result: 'locked' };
    }

    this.magAmmo -= 1;
    this.shotsFired += 1;
    let result = 'miss';
    let hitTarget = null;
    let pointsGained = 0;
    let hatTrickBonus = 0;
    let laserActivated = false;
    let slowMoActivated = false;

    if (hitTargetId !== null) {
      const t = this.targets.find((item) => item.id === hitTargetId && !item.destroyed);
      if (t) {
        hitTarget = t;
        if (t.kind === 'danger') {
          this.status = 'lost';
          this.loseReason = 'danger_hit';
          return { fired: true, result: 'danger', target: t, won: false, lost: true };
        }

        this.shotsHit += 1;
        t.hp -= 1;
        this.streak += 1;
        if (t.hp <= 0) {
          t.destroyed = true;
          result = 'shatter';
          const basePts = t.kind === 'gold' ? 300 : t.kind === 'armored' ? 150 : 100;
          pointsGained = basePts + Math.min(100, (this.streak - 1) * 20);
          this.score += pointsGained;
          if (t.kind === 'gold') this.reserveAmmo += 1;

          // Hat trick (3 consecutive hits) -> 15s Laser Sight + 150 bonus pts (no extra ammo)
          if (this.streak > 0 && this.streak % 3 === 0) {
            this.laserTimer = 15;
            hatTrickBonus = 150;
            this.score += hatTrickBonus;
            laserActivated = true;
          }
          // 4 consecutive hits -> 5s Slow-Mo
          if (this.streak > 0 && this.streak % 4 === 0) {
            this.slowMoTimer = 5;
            slowMoActivated = true;
          }
        } else {
          result = 'armor_hit';
          pointsGained = 50;
          this.score += pointsGained;
        }
        if (this.score > this.bestScore) this.bestScore = this.score;
      } else {
        this.streak = 0;
      }
    } else {
      this.streak = 0;
    }

    // EC-2: Final bullet winning shot takes precedence over out-of-ammo!
    if (this.remainingRequiredTargets === 0) {
      this.status = 'won';
      this.maxUnlockedRound = Math.max(
        this.maxUnlockedRound,
        Math.min(this.levels.length, this.currentLevel.id + 1)
      );
      const ammoBonus = (this.magAmmo + this.reserveAmmo) * 25;
      const perfectClear = this.shotsFired > 0 && this.shotsFired === this.shotsHit;
      const perfectBonus = perfectClear ? 300 : 0;
      this.score += ammoBonus + perfectBonus;
      const roundStars = perfectClear ? 3 : this.magAmmo + this.reserveAmmo >= 2 ? 2 : 1;
      const key = String(this.currentLevel.id);
      this.stars[key] = Math.max(this.stars[key] || 0, roundStars);
      this.lastRoundStars = roundStars;
      this.lastPerfectClear = perfectClear;
      if (this.score > this.bestScore) this.bestScore = this.score;
      return {
        fired: true,
        result,
        target: hitTarget,
        pointsGained,
        hatTrickBonus,
        laserActivated,
        slowMoActivated,
        won: true,
        lost: false,
        perfectClear,
        stars: roundStars,
      };
    }

    if (this.magAmmo === 0) {
      if (this.reserveAmmo > 0) {
        this.reloadTimer = RELOAD_DURATION;
      } else {
        this.status = 'lost';
        this.loseReason = 'out_of_ammo';
        return {
          fired: true,
          result,
          target: hitTarget,
          pointsGained,
          hatTrickBonus,
          laserActivated,
          slowMoActivated,
          won: false,
          lost: true,
        };
      }
    }

    return {
      fired: true,
      result,
      target: hitTarget,
      pointsGained,
      hatTrickBonus,
      laserActivated,
      slowMoActivated,
      won: false,
      lost: false,
    };
  }

  exportSave() {
    return {
      version: 1,
      round: this.currentLevel.id,
      maxUnlockedRound: this.maxUnlockedRound,
      bestScore: this.bestScore,
      muted: this.muted,
      stars: { ...this.stars },
    };
  }
}
