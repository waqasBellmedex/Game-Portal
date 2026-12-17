/**
 * Pure decoupled simulation engine for Apex Drift: Touge 3D.
 * Uses true heading-driven vehicle kinematics (carHeading + velocity vector + rear drift slip)
 * so 3D car orientation and road movement match 1-to-1 with silky-smooth realistic handling.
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
const MAX_HEADING_RAD = (34 * Math.PI) / 180; // Smooth max steering angle relative to road tangent
const MAX_SLIP_RAD = (54 * Math.PI) / 180; // Strictly clamped to prevent spin-out deadlock
const DRIFT_ENTER_RAD = (10 * Math.PI) / 180;
const APEX_MIN_SLIP_RAD = (11 * Math.PI) / 180;
const MIN_CRUISE_SPEED = 20.0;
const COMBO_GRACE_SEC = 2.4;
const WALL_KISS_MARGIN = 0.85;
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
      boostSpeed: 12.0 + uSave.nitroBoost * uCfg.nitroBoost.boostSpeedPerTier,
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
    // Auto-cruising athletic highway base speed (~140-180 km/h stock, 200+ upgraded)
    const targetSpeed = this.level.baseSpeed + 5.5 + stats.speedBonus;
    const startSpeed = Math.max(MIN_CRUISE_SPEED, targetSpeed * 0.62);

    this.run = {
      status: 'ready', // 'ready' | 'running' | 'paused' | 'won' | 'lost'
      failReason: null, // 'timeout' | 'score' | null
      elapsed: 0,
      timeRemaining: this.level.timeLimit,
      distance: 4.0,
      progress: 4.0 / this.track.totalLength,
      lateral: 0,
      lateralVel: 0,
      carHeading: 0, // Actual travel direction angle relative to road tangent (rad)
      driftSlip: 0, // Extra rear-end drift slip yaw on top of carHeading (rad)
      slipAngle: 0, // Total visual body yaw relative to road tangent = carHeading + driftSlip
      speed: startSpeed,
      targetSpeed,
      steerSmoothed: 0,
      wheelSpin: 0,
      nitro: 0.60,
      isBoosting: false,
      isDrifting: false,
      driftModeActive: false,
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
    if (typeof patch.boost === 'boolean') {
      this.input.boost = patch.boost;
      if (patch.boost) this.triggerNitro();
    }
    if (typeof patch.analogSteer === 'number' && Number.isFinite(patch.analogSteer)) {
      this.input.analogSteer = Math.max(-1, Math.min(1, patch.analogSteer));
    }
  }

  /**
   * One-click NOS activation: requires >= 50% nitro tank; once activated,
   * stays latched and burns smoothly until 0%, then begins refilling.
   */
  triggerNitro() {
    if (!this.run || this.run.status !== 'running') return false;
    if (!this.run.isBoosting && this.run.nitro >= 0.5) {
      this.run.isBoosting = true;
      this.run._nitroJustTriggered = true;
      return true;
    }
    return false;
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
      // Smooth post-finish coast down the continuation highway
      if (this.run.status === 'won' && Number.isFinite(rawDt) && rawDt > 0) {
        const dtCoast = Math.min(rawDt, MAX_DT);
        const r = this.run;
        r.speed = Math.max(14, r.speed * Math.exp(-0.45 * dtCoast));
        r.distance = Math.min(this.track.renderLength - 20, r.distance + r.speed * dtCoast);
        r.carHeading *= Math.exp(-4.5 * dtCoast);
        r.driftSlip *= Math.exp(-5.0 * dtCoast);
        r.slipAngle = r.carHeading + r.driftSlip;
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
    const isSteering = Math.abs(rawSteer) > 0.02;

    // 1. Frame-rate-independent smooth progressive steering input (responsive yet never twitchy)
    const steerSmoothRate = isSteering ? 6.8 * stats.steerResponse : 9.2 * stats.recoveryBonus;
    r.steerSmoothed += (rawSteer - r.steerSmoothed) * (1 - Math.exp(-steerSmoothRate * dt));

    // 2. True Heading-Driven Track Kinematics:
    //    - Steering smoothly sets desired travel heading relative to the road (responsive sweet spot: ~20° max carve!)
    //    - Road curvature naturally applies gentle realistic turn-out if you don't steer with the bend
    //    - Releasing steer smoothly aligns car parallel to the highway (natural caster stability)
    const driftMode = Boolean(this.input.handbrake);
    r.driftModeActive = driftMode;

    const maxCarveAngle = driftMode ? 0.36 : 0.30; // ~17° grip carve, ~20.5° drift carve
    const roadBendDrift = -sample.curvature * r.speed * 0.14; // Realistic gentle outward bend force
    const targetHeading = isSteering
      ? r.steerSmoothed * maxCarveAngle + roadBendDrift * 0.45
      : roadBendDrift * 0.65;

    const headingFollowRate = isSteering
      ? (driftMode ? 5.6 : 6.4) * stats.steerResponse
      : 5.2 * stats.recoveryBonus * grip;
    r.carHeading += (targetHeading - r.carHeading) * (1 - Math.exp(-headingFollowRate * dt));
    r.carHeading = Math.max(-MAX_HEADING_RAD, Math.min(MAX_HEADING_RAD, r.carHeading));

    // 3. Realistic Rear-End Drift Slip Yaw:
    //    - Normal steering on straights = clean planted grip (car faces exact direction it travels!)
    //    - Holding DRIFT (or tapping screen) OR carving hard into a curve smoothly swings the rear tail out!
    const curveDir = Math.abs(sample.curvature) > 0.004 ? Math.sign(sample.curvature) : 0;
    const driftDir = Math.abs(r.steerSmoothed) > 0.08 ? Math.sign(r.steerSmoothed) : curveDir;
    const lowGripBonus = 1.0 + (1.0 - Math.min(1.0, grip)) * 0.55;

    let targetDriftSlip = 0;
    if (driftMode) {
      // Active Drift Mode: kicks tail smoothly out in steer or curve direction for cinematic slides
      const activeDir = driftDir !== 0 ? driftDir : (r.driftSlip >= 0 ? 1 : -1);
      const steerFactor = Math.max(0.55, Math.abs(r.steerSmoothed));
      targetDriftSlip = activeDir * (0.44 * steerFactor + Math.abs(sample.curvature) * 7.5) * lowGripBonus;
    } else if (isSteering && Math.abs(sample.curvature) > 0.008) {
      // Natural sport cornering slip when carving fast through mountain bends
      targetDriftSlip = r.steerSmoothed * Math.min(0.24, Math.abs(sample.curvature) * 8.5) * lowGripBonus;
    }

    const slipRate = driftMode ? 4.8 * stats.steerResponse : 6.5 * stats.recoveryBonus * grip;
    r.driftSlip += (targetDriftSlip - r.driftSlip) * (1 - Math.exp(-slipRate * dt));
    r.driftSlip = Math.max(-0.62, Math.min(0.62, r.driftSlip));

    // Total visual yaw relative to road tangent (strictly clamped to prevent spin-out)
    r.slipAngle = Math.max(-MAX_SLIP_RAD, Math.min(MAX_SLIP_RAD, r.carHeading + r.driftSlip));

    // 4. One-Click Latched Nitro Boost (>= 50% to activate -> burns to 0% -> then refills)
    if (this.input.boost && !r.isBoosting && r.nitro >= 0.5) {
      r.isBoosting = true;
      r._nitroJustTriggered = true;
    }
    if (r._nitroJustTriggered) {
      r._nitroJustTriggered = false;
      events.push({ type: 'nitro_start' });
    }
    if (r.isBoosting) {
      r.nitro = Math.max(0, r.nitro - 0.32 * dt);
      if (r.nitro <= 0) {
        r.nitro = 0;
        r.isBoosting = false;
        events.push({ type: 'nitro_end' });
      }
    } else {
      // Only refills when NOT actively boosting
      r.nitro = Math.min(1, r.nitro + 0.045 * stats.nitroRecharge * dt);
    }

    // 5. Smooth Auto-Throttle Speed (always moves automatically — no gas pedal needed!)
    const slipRatio = Math.abs(r.driftSlip) / 0.62;
    const cornerDrag = slipRatio * (driftMode ? 3.2 : 1.4);
    const boostAdd = r.isBoosting ? stats.boostSpeed : 0;
    const desiredSpeed = Math.max(MIN_CRUISE_SPEED, r.targetSpeed + boostAdd - cornerDrag);
    const accelRate = r.speed < desiredSpeed
      ? (r.isBoosting ? 9.5 : 3.2) * stats.accelBonus
      : 2.8;
    r.speed += (desiredSpeed - r.speed) * (1 - Math.exp(-accelRate * dt));
    r.speed = Math.max(MIN_CRUISE_SPEED, r.speed);

    // 6. True Heading-Matched Road Velocity (graphics & movement match 1-to-1!)
    //    Forward speed along highway = speed * cos(carHeading)
    //    Lateral speed across highway = speed * sin(carHeading)
    //    (At 40 m/s & 17° carve, lateral speed is ~11.7 m/s — smooth, responsive, crosses lane cleanly in ~0.75s!)
    const forwardSpeed = Math.max(MIN_CRUISE_SPEED * 0.85, r.speed * Math.cos(r.carHeading));
    r.lateralVel = r.speed * Math.sin(r.carHeading);
    r.lateral += r.lateralVel * dt;
    r.distance += forwardSpeed * dt;
    r.progress = Math.min(1, r.distance / this.track.totalLength);
    r.wheelSpin += (r.speed / 0.34) * dt;

    // 7. Advance Rival Pace Car (Chapter 4)
    if (this.level.rivalSpeed > 0 && r.rivalDistance >= 0) {
      const rivalSample = this.track.sampleAt(r.rivalDistance);
      const rSpeed = (this.level.rivalSpeed + 4.0) * (1 - Math.min(0.14, Math.abs(rivalSample.curvature) * 2.5));
      r.rivalDistance = Math.min(this.track.renderLength - 20, r.rivalDistance + rSpeed * dt);
      const desiredRivalLat = Math.max(
        -maxLateral * 0.6,
        Math.min(maxLateral * 0.6, rivalSample.curvature * 90)
      );
      r.rivalLateral += (desiredRivalLat - r.rivalLateral) * (1 - Math.exp(-2.8 * dt));
      const desiredRivalSlip = Math.max(-0.50, Math.min(0.50, rivalSample.curvature * 14));
      r.rivalSlipAngle += (desiredRivalSlip - r.rivalSlipAngle) * (1 - Math.exp(-3.6 * dt));
    }

    // 8. Smooth Guardrail Contact (gentle slide along steel barrier without violent pinball bounce)
    let hitWallThisTick = false;
    if (r.lateral > maxLateral) {
      r.lateral = maxLateral;
      if (r.carHeading > 0) r.carHeading = -Math.min(0.08, r.carHeading * 0.25);
      hitWallThisTick = 'right';
    } else if (r.lateral < -maxLateral) {
      r.lateral = -maxLateral;
      if (r.carHeading < 0) r.carHeading = Math.min(0.08, -r.carHeading * 0.25);
      hitWallThisTick = 'left';
    }

    if (hitWallThisTick && r.wallScrapeTimer <= 0) {
      r.wallScrapeTimer = 0.55;
      r.wallHits += 1;
      r.speed = Math.max(MIN_CRUISE_SPEED, r.speed * 0.88);
      r.driftSlip *= 0.45;
      r.slipAngle = r.carHeading + r.driftSlip;
      this._breakCombo(events, 'wall_hit');
      events.push({ type: 'wall_hit', side: hitWallThisTick, wallHits: r.wallHits });
    }

    // 9. Chicane (Tire Barrier) collision checks
    if (Array.isArray(this.level.chicanes)) {
      for (const ch of this.level.chicanes) {
        if (r.chicaneCooldowns.has(ch.id)) continue;
        const chDist = ch.progress * this.track.totalLength;
        if (Math.abs(r.distance - chDist) < 2.4 && Math.abs(r.lateral - ch.lateralOffset) < 1.85) {
          r.chicaneCooldowns.set(ch.id, CHICANE_COOLDOWN);
          r.wallHits += 1;
          r.speed = Math.max(MIN_CRUISE_SPEED, r.speed * 0.82);
          const pushDir = ch.lateralOffset >= 0 ? -1 : 1;
          r.lateral = Math.max(-maxLateral, Math.min(maxLateral, r.lateral + pushDir * 1.25));
          r.carHeading = pushDir * 0.14;
          r.driftSlip *= 0.4;
          r.slipAngle = r.carHeading + r.driftSlip;
          this._breakCombo(events, 'chicane_hit');
          events.push({ type: 'chicane_hit', id: ch.id, side: ch.side });
        }
      }
    }

    // 10. Drift state & combo scoring
    const absSlip = Math.abs(r.slipAngle);
    const driftingNow = (absSlip >= DRIFT_ENTER_RAD || (driftMode && Math.abs(r.driftSlip) >= 0.14)) && !hitWallThisTick;
    r.isDrifting = driftingNow;

    if (driftingNow) {
      r.driftDuration += dt;
      r.comboGraceTimer = COMBO_GRACE_SEC;

      if (!r.isBoosting) {
        r.nitro = Math.min(1, r.nitro + (0.14 + (absSlip / MAX_SLIP_RAD) * 0.14) * stats.nitroRecharge * dt);
      }

      const chargeRate = (0.44 + (absSlip / MAX_SLIP_RAD) * 0.72) * dt;
      r.comboCharge += chargeRate;
      if (r.comboCharge >= 1.0 && r.multiplier < MAX_MULTIPLIER) {
        r.comboCharge -= 1.0;
        r.multiplier = Math.min(MAX_MULTIPLIER, Math.round((r.multiplier + 0.5) * 10) / 10);
        if (r.multiplier > r.maxCombo) r.maxCombo = r.multiplier;
        events.push({ type: 'multiplier_up', multiplier: r.multiplier });
      }

      const angleFactor = 0.75 + (absSlip / MAX_SLIP_RAD) * 1.55;
      const speedFactor = r.speed / 34.0;
      const pts = 290 * angleFactor * speedFactor * r.multiplier * stats.scoreMultiplier * dt;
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
    if (this.run) {
      this.run.targetSpeed = this.level.baseSpeed + 5.5 + this.getUpgradeStats().speedBonus;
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
      carHeading: r.carHeading,
      driftSlip: r.driftSlip,
      slipAngle: r.slipAngle,
      slipDeg: Math.round((Math.abs(r.slipAngle) * 180) / Math.PI),
      steerSmoothed: r.steerSmoothed,
      wheelSpin: r.wheelSpin,
      nitro: r.nitro,
      isBoosting: r.isBoosting,
      isDrifting: r.isDrifting,
      driftModeActive: r.driftModeActive,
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
