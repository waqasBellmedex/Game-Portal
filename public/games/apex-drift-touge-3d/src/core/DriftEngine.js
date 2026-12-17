/**
 * Pure decoupled simulation engine for Apex Drift: Touge 3D.
 * Tuned for smooth, planted, realistic RWD drift physics, Nitro Boost,
 * and full Garage customization (Engine, Wheels, Drift Suspension, Nitro, Paints, Rims, Underglow).
 * Zero DOM / Three.js imports — fully testable via Node's native test runner.
 */

import {
  validateLevelsData,
  validateUpgradesData,
  sanitizeSaveData,
  createDefaultSave,
} from './SchemaValidator.js';
import { TrackSpline } from './TrackSpline.js';

const SAVE_KEY = 'apex_drift_touge_3d_save_v1';

// Core physics & scoring constants
const MAX_DT = 0.05;
const CAR_HALF_WIDTH = 1.05;
const MAX_SLIP_RAD = (58 * Math.PI) / 180; // Strictly clamped to prevent spin-out deadlock
const DRIFT_ENTER_RAD = (10 * Math.PI) / 180;
const APEX_MIN_SLIP_RAD = (11 * Math.PI) / 180;
const MIN_CRUISE_SPEED = 16.0;
const COMBO_GRACE_SEC = 2.3;
const WALL_KISS_MARGIN = 0.80;
const WALL_KISS_COOLDOWN = 1.0;
const CHICANE_COOLDOWN = 0.85;
const MAX_MULTIPLIER = 5.0;

export class DriftEngine {
  constructor(levelsData, upgradesData, storageAdapter = null) {
    validateLevelsData(levelsData);
    validateUpgradesData(upgradesData);

    this.levelsData = levelsData;
    this.upgradesData = upgradesData;
    this.storage = storageAdapter;

    this.chaptersById = new Map(levelsData.chapters.map((c) => [c.id, c]));
    this.levelsById = new Map(levelsData.levels.map((l) => [l.id, l]));
    this.maxLevel = levelsData.levels.length;

    this.save = this._loadSave();
    this.level = null;
    this.chapter = null;
    this.track = null;

    this.input = {
      left: false,
      right: false,
      handbrake: false,
      boost: false,
      analogSteer: 0,
    };

    this.run = null;
    this.loadLevel(this.save.unlockedLevel);
  }

  _loadSave() {
    if (!this.storage) {
      return createDefaultSave(this.upgradesData);
    }
    try {
      const rawStr = this.storage.getItem(SAVE_KEY);
      if (!rawStr) return createDefaultSave(this.upgradesData);
      const parsed = JSON.parse(rawStr);
      return sanitizeSaveData(parsed, this.maxLevel, this.upgradesData);
    } catch {
      return createDefaultSave(this.upgradesData);
    }
  }

  _persistSave() {
    if (!this.storage) return;
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.save));
    } catch {
      // Ignore QuotaExceededError / SecurityError in private browsing
    }
  }

  getUpgradeStats() {
    const uCfg = this.upgradesData.upgrades;
    const uSave = this.save.upgrades;
    return {
      speedBonus: uSave.engineSpeed * uCfg.engineSpeed.speedBonusPerTier,
      accelBonus: 1 + uSave.engineSpeed * uCfg.engineSpeed.accelBonusPerTier,
      gripBonus: uSave.wheelsGrip * uCfg.wheelsGrip.gripBonusPerTier,
      recoveryBonus: 1 + uSave.wheelsGrip * uCfg.wheelsGrip.recoveryBonusPerTier,
      scoreMultiplier: 1 + uSave.driftAngle * uCfg.driftAngle.scoreBonusPerTier,
      steerResponse: 1 + uSave.driftAngle * uCfg.driftAngle.steerResponsePerTier,
      boostSpeed: 10.5 + uSave.nitroBoost * uCfg.nitroBoost.boostSpeedPerTier,
      nitroRecharge: 1 + uSave.nitroBoost * uCfg.nitroBoost.rechargePerTier,
    };
  }

  getSelectedPaint() {
    return (
      this.upgradesData.paints.find((p) => p.id === this.save.selectedPaint) ||
      this.upgradesData.paints[0]
    );
  }

  getSelectedWheel() {
    return (
      this.upgradesData.wheels.find((w) => w.id === this.save.selectedWheel) ||
      this.upgradesData.wheels[0]
    );
  }

  getSelectedUnderglow() {
    return (
      this.upgradesData.underglow.find((g) => g.id === this.save.selectedUnderglow) ||
      this.upgradesData.underglow[0]
    );
  }

  loadLevel(levelId) {
    const clampedId = Math.max(1, Math.min(this.maxLevel, Math.floor(Number(levelId) || 1)));
    this.level = this.levelsById.get(clampedId) || this.levelsData.levels[0];
    this.chapter = this.chaptersById.get(this.level.chapter) || this.levelsData.chapters[0];
    this.track = new TrackSpline(this.level.segments);
    this.resetRun();
    return this.getSnapshot();
  }

  resetRun() {
    this.clearInputs();
    const stats = this.getUpgradeStats();
    const startSpeed = Math.max(MIN_CRUISE_SPEED, this.level.baseSpeed * 0.72);

    this.run = {
      status: 'ready', // 'ready' | 'running' | 'paused' | 'won' | 'lost'
      failReason: null, // 'timeout' | 'score' | null
      elapsed: 0,
      timeRemaining: this.level.timeLimit,
      distance: 4.0,
      progress: 4.0 / this.track.totalLength,
      lateral: 0,
      lateralVel: 0,
      speed: startSpeed,
      targetSpeed: this.level.baseSpeed + stats.speedBonus,
      slipAngle: 0,
      steerSmoothed: 0,
      wheelSpin: 0,
      nitro: 0.55, // Start with half tank so player can feel boost right away
      isBoosting: false,
      isDrifting: false,
      driftDuration: 0,
      totalScore: 0,
      pendingDriftScore: 0,
      multiplier: 1.0,
      comboCharge: 0,
      comboGraceTimer: 0,
      wallHits: 0,
      apexClips: 0,
      wallKisses: 0,
      maxCombo: 1.0,
      starsEarned: 0,
      coinsEarned: 0,
      triggeredApexIds: new Set(),
      wallKissCooldown: { left: 0, right: 0 },
      chicaneCooldowns: new Map(),
      wallScrapeTimer: 0,
      rivalDistance: this.level.rivalSpeed > 0 ? 24.0 : -1,
      rivalLateral: 0,
      rivalSlipAngle: 0,
      finishedEmitted: false,
    };
  }

  startRun() {
    if (this.run.status === 'ready' || this.run.status === 'paused') {
      this.run.status = 'running';
    }
  }

  pauseRun() {
    if (this.run.status === 'running') {
      this.run.status = 'paused';
      this.clearInputs();
    }
  }

  resumeRun() {
    if (this.run.status === 'paused') {
      this.run.status = 'running';
    }
  }

  setInput(patch = {}) {
    if (typeof patch.left === 'boolean') this.input.left = patch.left;
    if (typeof patch.right === 'boolean') this.input.right = patch.right;
    if (typeof patch.handbrake === 'boolean') this.input.handbrake = patch.handbrake;
    if (typeof patch.boost === 'boolean') this.input.boost = patch.boost;
    if (typeof patch.analogSteer === 'number' && Number.isFinite(patch.analogSteer)) {
      this.input.analogSteer = Math.max(-1, Math.min(1, patch.analogSteer));
    }
  }

  clearInputs() {
    this.input.left = false;
    this.input.right = false;
    this.input.handbrake = false;
    this.input.boost = false;
    this.input.analogSteer = 0;
  }

  _resolveSteerInput() {
    let digital = 0;
    if (this.input.left && !this.input.right) digital = -1;
    else if (this.input.right && !this.input.left) digital = 1;
    else if (this.input.left && this.input.right) digital = 0;

    if (digital !== 0) return digital;
    return Number.isFinite(this.input.analogSteer)
      ? Math.max(-1, Math.min(1, this.input.analogSteer))
      : 0;
  }

  _bankPendingDrift(events) {
    if (this.run.pendingDriftScore > 0) {
      const gained = Math.round(this.run.pendingDriftScore);
      this.run.totalScore += gained;
      this.run.pendingDriftScore = 0;
      events.push({ type: 'drift_banked', points: gained, totalScore: this.run.totalScore });
    }
  }

  _breakCombo(events, reason) {
    const lost = Math.round(this.run.pendingDriftScore);
    this.run.pendingDriftScore = 0;
    this.run.multiplier = 1.0;
    this.run.comboCharge = 0;
    this.run.comboGraceTimer = 0;
    this.run.driftDuration = 0;
    if (lost > 0) {
      events.push({ type: 'combo_broken', lost, reason });
    }
  }

  step(rawDt) {
    const events = [];
    if (this.run.status !== 'running') {
      // Gently roll forward on cooldown road after winning so finish feels cinematic
      if (this.run.status === 'won' && Number.isFinite(rawDt) && rawDt > 0) {
        const dtCoast = Math.min(rawDt, MAX_DT);
        const r = this.run;
        r.speed = Math.max(10, r.speed * (1 - 0.6 * dtCoast));
        r.distance = Math.min(this.track.renderLength - 18, r.distance + r.speed * dtCoast);
        r.slipAngle *= Math.max(0, 1 - 4.5 * dtCoast);
        r.wheelSpin += (r.speed / 0.34) * dtCoast;
      }
      return { events, snapshot: this.getSnapshot() };
    }

    const dt = Number.isFinite(rawDt) ? Math.min(Math.max(rawDt, 0), MAX_DT) : 0;
    if (dt <= 0) {
      return { events, snapshot: this.getSnapshot() };
    }

    const r = this.run;
    const stats = this.getUpgradeStats();
    const grip = Math.min(1.28, this.chapter.grip + stats.gripBonus);
    const maxLateral = Math.max(1.5, this.level.roadWidth * 0.5 - CAR_HALF_WIDTH);

    // Cooldowns
    r.wallKissCooldown.left = Math.max(0, r.wallKissCooldown.left - dt);
    r.wallKissCooldown.right = Math.max(0, r.wallKissCooldown.right - dt);
    r.wallScrapeTimer = Math.max(0, r.wallScrapeTimer - dt);
    for (const [id, cd] of r.chicaneCooldowns.entries()) {
      const nextCd = cd - dt;
      if (nextCd <= 0) r.chicaneCooldowns.delete(id);
      else r.chicaneCooldowns.set(id, nextCd);
    }

    const sample = this.track.sampleAt(r.distance);
    const rawSteer = this._resolveSteerInput();

    // Progressive, silky-smooth steering (gentle tap = fine lane carve, hold = deep turn-in)
    const isSteering = Math.abs(rawSteer) > 0.02;
    const steerRate = isSteering
      ? 3.7 * stats.steerResponse
      : 6.2 * stats.recoveryBonus;
    r.steerSmoothed += (rawSteer - r.steerSmoothed) * Math.min(1, steerRate * dt);

    // Realistic progressive RWD slip angle:
    // Normal steering carves cleanly with mild sport slip; DRIFT (handbrake) deepens slide smoothly
    const handbrakeBoost = this.input.handbrake ? 1.62 : 1.0;
    const curveKick = sample.curvature * r.speed * 0.32;
    const lowGripSlipGain = 1.0 + (1.0 - Math.min(1.0, grip)) * 0.65;

    const targetSlip = isSteering || this.input.handbrake
      ? Math.max(
          -MAX_SLIP_RAD,
          Math.min(
            MAX_SLIP_RAD,
            (r.steerSmoothed * 0.50 * handbrakeBoost + curveKick * 0.45) * lowGripSlipGain
          )
        )
      : Math.max(-MAX_SLIP_RAD * 0.28, Math.min(MAX_SLIP_RAD * 0.28, curveKick * 0.22));

    const slipFollowRate = isSteering
      ? (3.1 + (this.input.handbrake ? 2.1 : 0)) * stats.steerResponse
      : 4.8 * stats.recoveryBonus * grip;

    r.slipAngle += (targetSlip - r.slipAngle) * Math.min(1, slipFollowRate * dt);
    r.slipAngle = Math.max(-MAX_SLIP_RAD, Math.min(MAX_SLIP_RAD, r.slipAngle));

    // Nitro Boost logic
    const canBoost = this.input.boost && r.nitro > 0.04;
    if (canBoost) {
      if (!r.isBoosting) {
        events.push({ type: 'nitro_start' });
      }
      r.isBoosting = true;
      r.nitro = Math.max(0, r.nitro - 0.34 * dt);
    } else {
      r.isBoosting = false;
      // Passive slow trickle recharge + faster recharge while drifting
      r.nitro = Math.min(1, r.nitro + 0.03 * stats.nitroRecharge * dt);
    }

    // Speed dynamics (higher thrilling highway speeds + Nitro surge!)
    const slipRatio = Math.abs(r.slipAngle) / MAX_SLIP_RAD;
    const cornerDrag = slipRatio * (this.input.handbrake ? 4.2 : 2.1);
    const boostAdd = r.isBoosting ? stats.boostSpeed : 0;
    const desiredSpeed = Math.max(MIN_CRUISE_SPEED, r.targetSpeed + boostAdd - cornerDrag);
    const accelRate = r.speed < desiredSpeed
      ? (r.isBoosting ? 14.0 : 7.5) * stats.accelBonus
      : 3.8;
    r.speed += (desiredSpeed - r.speed) * Math.min(1, accelRate * dt);
    r.speed = Math.max(MIN_CRUISE_SPEED, r.speed);

    // Realistic planted lateral velocity (eliminates twitchy left/right over-cutting!)
    const centrifugalPush = -sample.curvature * r.speed * r.speed * 0.125;
    const steerLatForce = r.steerSmoothed * (5.6 + r.speed * 0.088) * (0.82 + 0.18 * grip);
    const slipAssist = Math.sin(r.slipAngle) * r.speed * 0.09;
    const desiredLatVel = steerLatForce + slipAssist + centrifugalPush;

    const latDamping = (5.4 + 2.6 * grip) * stats.recoveryBonus;
    r.lateralVel += (desiredLatVel - r.lateralVel) * Math.min(1, latDamping * dt);
    r.lateral += r.lateralVel * dt;

    // Advance forward along spline & spin wheels realistically
    const forwardSpeed = Math.max(MIN_CRUISE_SPEED * 0.85, r.speed * Math.cos(r.slipAngle * 0.48));
    r.distance += forwardSpeed * dt;
    r.progress = Math.min(1, r.distance / this.track.totalLength);
    r.wheelSpin += (r.speed / 0.34) * dt;

    // Advance Rival Pace Car (Chapter 4)
    if (this.level.rivalSpeed > 0 && r.rivalDistance >= 0) {
      const rivalSample = this.track.sampleAt(r.rivalDistance);
      const rSpeed = this.level.rivalSpeed * (1 - Math.min(0.16, Math.abs(rivalSample.curvature) * 2.8));
      r.rivalDistance = Math.min(this.track.renderLength - 20, r.rivalDistance + rSpeed * dt);
      const desiredRivalLat = Math.max(
        -maxLateral * 0.6,
        Math.min(maxLateral * 0.6, rivalSample.curvature * 90)
      );
      r.rivalLateral += (desiredRivalLat - r.rivalLateral) * Math.min(1, 2.8 * dt);
      const desiredRivalSlip = Math.max(-0.55, Math.min(0.55, rivalSample.curvature * 14));
      r.rivalSlipAngle += (desiredRivalSlip - r.rivalSlipAngle) * Math.min(1, 3.6 * dt);
    }

    // Track Bounds & Guardrail Collision (gentle realistic scrape rebound)
    let hitWallThisTick = false;
    if (r.lateral > maxLateral) {
      r.lateral = maxLateral;
      r.lateralVel = -Math.max(2.6, Math.abs(r.lateralVel) * 0.42);
      hitWallThisTick = 'right';
    } else if (r.lateral < -maxLateral) {
      r.lateral = -maxLateral;
      r.lateralVel = Math.max(2.6, Math.abs(r.lateralVel) * 0.42);
      hitWallThisTick = 'left';
    }

    if (hitWallThisTick && r.wallScrapeTimer <= 0) {
      r.wallScrapeTimer = 0.50;
      r.wallHits += 1;
      r.speed = Math.max(MIN_CRUISE_SPEED, r.speed * 0.84);
      r.slipAngle *= 0.45;
      this._breakCombo(events, 'wall_hit');
      events.push({ type: 'wall_hit', side: hitWallThisTick, wallHits: r.wallHits });
    }

    // Chicane (Tire Barrier) collision checks
    if (Array.isArray(this.level.chicanes)) {
      for (const ch of this.level.chicanes) {
        if (r.chicaneCooldowns.has(ch.id)) continue;
        const chDist = ch.progress * this.track.totalLength;
        if (Math.abs(r.distance - chDist) < 2.4 && Math.abs(r.lateral - ch.lateralOffset) < 1.85) {
          r.chicaneCooldowns.set(ch.id, CHICANE_COOLDOWN);
          r.wallHits += 1;
          r.speed = Math.max(MIN_CRUISE_SPEED, r.speed * 0.80);
          const pushDir = ch.lateralOffset >= 0 ? -1 : 1;
          r.lateral = Math.max(-maxLateral, Math.min(maxLateral, r.lateral + pushDir * 1.3));
          r.lateralVel = pushDir * 5.2;
          r.slipAngle *= 0.4;
          this._breakCombo(events, 'chicane_hit');
          events.push({ type: 'chicane_hit', id: ch.id, side: ch.side });
        }
      }
    }

    // Drift state & combo scoring
    const absSlip = Math.abs(r.slipAngle);
    const driftingNow = absSlip >= DRIFT_ENTER_RAD && !hitWallThisTick;
    r.isDrifting = driftingNow;

    if (driftingNow) {
      r.driftDuration += dt;
      r.comboGraceTimer = COMBO_GRACE_SEC;

      // Drifting actively charges Nitro gauge
      if (!r.isBoosting) {
        r.nitro = Math.min(1, r.nitro + (0.14 + (absSlip / MAX_SLIP_RAD) * 0.14) * stats.nitroRecharge * dt);
      }

      const chargeRate = (0.42 + (absSlip / MAX_SLIP_RAD) * 0.70) * dt;
      r.comboCharge += chargeRate;
      if (r.comboCharge >= 1.0 && r.multiplier < MAX_MULTIPLIER) {
        r.comboCharge -= 1.0;
        r.multiplier = Math.min(MAX_MULTIPLIER, Math.round((r.multiplier + 0.5) * 10) / 10);
        if (r.multiplier > r.maxCombo) r.maxCombo = r.multiplier;
        events.push({ type: 'multiplier_up', multiplier: r.multiplier });
      }

      const angleFactor = 0.72 + (absSlip / MAX_SLIP_RAD) * 1.55;
      const speedFactor = r.speed / 30.0;
      const pts = 285 * angleFactor * speedFactor * r.multiplier * stats.scoreMultiplier * dt;
      r.pendingDriftScore += pts;

      // Wall-Kiss Bonus
      const distToRight = maxLateral - r.lateral;
      const distToLeft = r.lateral + maxLateral;
      if (distToRight > 0.05 && distToRight <= WALL_KISS_MARGIN && r.wallKissCooldown.right <= 0) {
        r.wallKissCooldown.right = WALL_KISS_COOLDOWN;
        r.wallKisses += 1;
        const bonus = Math.round(350 * r.multiplier * stats.scoreMultiplier);
        r.pendingDriftScore += bonus;
        events.push({ type: 'wall_kiss', side: 'right', points: bonus });
      } else if (distToLeft > 0.05 && distToLeft <= WALL_KISS_MARGIN && r.wallKissCooldown.left <= 0) {
        r.wallKissCooldown.left = WALL_KISS_COOLDOWN;
        r.wallKisses += 1;
        const bonus = Math.round(350 * r.multiplier * stats.scoreMultiplier);
        r.pendingDriftScore += bonus;
        events.push({ type: 'wall_kiss', side: 'left', points: bonus });
      }

      // Apex Clip Bonus
      if (absSlip >= APEX_MIN_SLIP_RAD && Array.isArray(this.level.apexZones)) {
        for (const az of this.level.apexZones) {
          if (r.triggeredApexIds.has(az.id)) continue;
          if (r.progress >= az.progressStart && r.progress <= az.progressEnd) {
            const innerThreshold = this.level.roadWidth * 0.12;
            const onInnerSide =
              az.side === 'right' ? r.lateral >= innerThreshold : r.lateral <= -innerThreshold;
            if (onInnerSide) {
              r.triggeredApexIds.add(az.id);
              r.apexClips += 1;
              r.comboGraceTimer = COMBO_GRACE_SEC;
              const bonus = Math.round(az.bonus * r.multiplier * stats.scoreMultiplier);
              r.pendingDriftScore += bonus;
              events.push({ type: 'apex_clip', id: az.id, side: az.side, points: bonus });
            }
          }
        }
      }
    } else if (r.comboGraceTimer > 0) {
      r.comboGraceTimer -= dt;
      if (r.comboGraceTimer <= 0) {
        r.comboGraceTimer = 0;
        this._bankPendingDrift(events);
        r.multiplier = 1.0;
        r.comboCharge = 0;
        r.driftDuration = 0;
      }
    }

    r.elapsed += dt;
    r.timeRemaining = Math.max(0, r.timeRemaining - dt);

    // Finish BEFORE Timeout (player-favorable tie-break)
    if (r.distance >= this.track.totalLength) {
      this._bankPendingDrift(events);
      this._finishRun(events);
    } else if (r.timeRemaining <= 0) {
      this._bankPendingDrift(events);
      this._failRun(events, 'timeout');
    }

    return { events, snapshot: this.getSnapshot() };
  }

  _finishRun(events) {
    const r = this.run;
    if (r.finishedEmitted) return;
    r.finishedEmitted = true;

    if (r.totalScore < this.level.targetScore) {
      r.status = 'lost';
      r.failReason = 'score';
      r.starsEarned = 0;
      r.coinsEarned = Math.round(this.level.coinReward * 0.30);
      this.save.coins += r.coinsEarned;
      this._persistSave();
      events.push({
        type: 'level_failed',
        reason: 'score',
        totalScore: r.totalScore,
        targetScore: this.level.targetScore,
        coinsEarned: r.coinsEarned,
      });
      return;
    }

    r.status = 'won';
    r.failReason = null;

    let stars = 1;
    if (r.totalScore >= this.level.silverScore) stars = 2;
    if (r.totalScore >= this.level.goldScore && r.wallHits <= 2) stars = 3;
    r.starsEarned = stars;

    const lvlKey = String(this.level.id);
    const prevBestStars = this.save.bestStars[lvlKey] || 0;
    const prevBestScore = this.save.bestScores[lvlKey] || 0;
    const firstClearBonus = prevBestStars === 0 ? Math.round(this.level.coinReward * 0.5) : 0;
    r.coinsEarned = Math.round(this.level.coinReward * (0.75 + stars * 0.25)) + firstClearBonus;

    this.save.coins += r.coinsEarned;
    if (r.totalScore > prevBestScore) this.save.bestScores[lvlKey] = r.totalScore;
    if (stars > prevBestStars) this.save.bestStars[lvlKey] = stars;
    if (this.level.id >= this.save.unlockedLevel && this.level.id < this.maxLevel) {
      this.save.unlockedLevel = this.level.id + 1;
    }
    this._persistSave();

    events.push({
      type: 'level_complete',
      levelId: this.level.id,
      totalScore: r.totalScore,
      stars,
      coinsEarned: r.coinsEarned,
    });
  }

  _failRun(events, reason) {
    const r = this.run;
    if (r.finishedEmitted) return;
    r.finishedEmitted = true;
    r.status = 'lost';
    r.failReason = reason;
    r.starsEarned = 0;
    r.coinsEarned = Math.round(this.level.coinReward * 0.20);
    this.save.coins += r.coinsEarned;
    this._persistSave();
    events.push({
      type: 'level_failed',
      reason,
      totalScore: r.totalScore,
      targetScore: this.level.targetScore,
      coinsEarned: r.coinsEarned,
    });
  }

  buyUpgrade(trackId) {
    const cfg = this.upgradesData.upgrades[trackId];
    if (!cfg) return { ok: false, reason: 'unknown_upgrade' };
    const currentTier = this.save.upgrades[trackId] ?? 0;
    if (currentTier >= cfg.maxTier) return { ok: false, reason: 'max_tier' };
    const cost = cfg.costs[currentTier];
    if (this.save.coins < cost) return { ok: false, reason: 'insufficient_coins' };

    this.save.coins -= cost;
    this.save.upgrades[trackId] = currentTier + 1;
    this._persistSave();
    // Refresh active targetSpeed immediately if in ready/paused state
    if (this.run) {
      this.run.targetSpeed = this.level.baseSpeed + this.getUpgradeStats().speedBonus;
    }
    return { ok: true, tier: currentTier + 1, coins: this.save.coins };
  }

  _buyOrSelectCosmetic(listKey, ownedKey, selectedKey, itemId) {
    const list = this.upgradesData[listKey] || [];
    const item = list.find((x) => x.id === itemId);
    if (!item) return { ok: false, reason: `unknown_${listKey}` };

    if (this.save[ownedKey].includes(itemId)) {
      this.save[selectedKey] = itemId;
      this._persistSave();
      return { ok: true, selected: itemId, coins: this.save.coins };
    }
    if (this.save.coins < item.cost) {
      return { ok: false, reason: 'insufficient_coins' };
    }
    this.save.coins -= item.cost;
    this.save[ownedKey].push(itemId);
    this.save[selectedKey] = itemId;
    this._persistSave();
    return { ok: true, selected: itemId, coins: this.save.coins };
  }

  buyOrSelectPaint(paintId) {
    const res = this._buyOrSelectCosmetic('paints', 'ownedPaints', 'selectedPaint', paintId);
    return res.ok ? { ...res, selectedPaint: res.selected } : res;
  }

  buyOrSelectWheel(wheelId) {
    const res = this._buyOrSelectCosmetic('wheels', 'ownedWheels', 'selectedWheel', wheelId);
    return res.ok ? { ...res, selectedWheel: res.selected } : res;
  }

  buyOrSelectUnderglow(glowId) {
    const res = this._buyOrSelectCosmetic('underglow', 'ownedUnderglow', 'selectedUnderglow', glowId);
    return res.ok ? { ...res, selectedUnderglow: res.selected } : res;
  }

  getSnapshot() {
    const r = this.run;
    const worldPos = this.track.worldFromTrack(r.distance, r.lateral, 0);
    const rivalPos =
      this.level.rivalSpeed > 0 && r.rivalDistance >= 0
        ? this.track.worldFromTrack(r.rivalDistance, r.rivalLateral, 0)
        : null;

    return {
      level: this.level,
      chapter: this.chapter,
      trackLength: this.track.totalLength,
      status: r.status,
      failReason: r.failReason,
      elapsed: r.elapsed,
      timeRemaining: r.timeRemaining,
      distance: r.distance,
      progress: r.progress,
      lateral: r.lateral,
      speed: r.speed,
      speedKmh: Math.round(r.speed * 3.6),
      slipAngle: r.slipAngle,
      slipDeg: Math.round((Math.abs(r.slipAngle) * 180) / Math.PI),
      steerSmoothed: r.steerSmoothed,
      wheelSpin: r.wheelSpin,
      nitro: r.nitro,
      isBoosting: r.isBoosting,
      isDrifting: r.isDrifting,
      totalScore: r.totalScore,
      pendingDriftScore: Math.round(r.pendingDriftScore),
      liveDisplayScore: r.totalScore + Math.round(r.pendingDriftScore),
      multiplier: r.multiplier,
      comboCharge: r.comboCharge,
      comboGraceRatio: r.comboGraceTimer / COMBO_GRACE_SEC,
      wallHits: r.wallHits,
      apexClips: r.apexClips,
      wallKisses: r.wallKisses,
      starsEarned: r.starsEarned,
      coinsEarned: r.coinsEarned,
      triggeredApexIds: r.triggeredApexIds,
      worldPos,
      rival: rivalPos
        ? {
            distance: r.rivalDistance,
            lateral: r.rivalLateral,
            slipAngle: r.rivalSlipAngle,
            worldPos: rivalPos,
          }
        : null,
      save: this.save,
      paint: this.getSelectedPaint(),
      wheel: this.getSelectedWheel(),
      underglow: this.getSelectedUnderglow(),
    };
  }
}
