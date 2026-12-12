export const BossPhase = Object.freeze({
  IdleSpin: "IdleSpin",
  ParryTelegraph: "ParryTelegraph",
  ActiveParrySweep: "ActiveParrySweep",
  Recovery: "Recovery",
  Defeated: "Defeated",
});

/**
 * Pure Champion Boss Sword-Parry State Machine (Core).
 */
export class BossController {
  constructor(bossDef, onEvent = null) {
    this.bossDef = bossDef;
    this.onEvent = onEvent || (() => {});
    this.phase = BossPhase.IdleSpin;
    this.phaseTimer = bossDef.idleDurationSec ?? 3.0;
    this.phaseDuration = this.phaseTimer;
    this.flinchTimer = 0;
    this.sweepProgress = 0;
  }

  _setPhase(nextPhase, duration) {
    this.phase = nextPhase;
    this.phaseDuration = duration;
    this.phaseTimer = duration;
    this.sweepProgress = 0;
    this.onEvent({
      type: "OnBossPhaseChanged",
      phase: nextPhase,
      duration,
      bossId: this.bossDef.id,
    });
  }

  update(dt) {
    if (this.phase === BossPhase.Defeated) return;

    if (this.flinchTimer > 0) {
      this.flinchTimer = Math.max(0, this.flinchTimer - dt);
    }

    this.phaseTimer -= dt;
    if (this.phase === BossPhase.ActiveParrySweep && this.phaseDuration > 0) {
      this.sweepProgress = Math.min(
        1,
        Math.max(0, 1 - this.phaseTimer / this.phaseDuration)
      );
    }

    if (this.phaseTimer > 0) return;

    switch (this.phase) {
      case BossPhase.IdleSpin:
        this._setPhase(
          BossPhase.ParryTelegraph,
          this.bossDef.telegraphDurationSec ?? 0.60
        );
        break;
      case BossPhase.ParryTelegraph:
        this._setPhase(
          BossPhase.ActiveParrySweep,
          this.bossDef.parryDurationSec ?? 0.90
        );
        break;
      case BossPhase.ActiveParrySweep:
        this._setPhase(
          BossPhase.Recovery,
          this.bossDef.recoveryDurationSec ?? 1.20
        );
        break;
      case BossPhase.Recovery:
        this._setPhase(
          BossPhase.IdleSpin,
          this.bossDef.idleDurationSec ?? 2.5
        );
        break;
      default:
        break;
    }
  }

  /**
   * Returns true if target rim angle falls inside boss sword parry lane.
   */
  isAngleInParryLane(rimAngleDeg) {
    return (
      rimAngleDeg >= this.bossDef.parryMinDeg &&
      rimAngleDeg <= this.bossDef.parryMaxDeg
    );
  }

  isDangerParryActiveOrTelegraph(rimAngleDeg) {
    if (
      this.phase !== BossPhase.ActiveParrySweep &&
      this.phase !== BossPhase.ParryTelegraph
    ) {
      return false;
    }
    return this.isAngleInParryLane(rimAngleDeg);
  }

  /**
   * Checks incoming blade crossing parry plane (`y >= parryPlaneY`).
   */
  checkBladeParry({ rimAngleDeg, isEmberStrike }) {
    if (this.phase !== BossPhase.ActiveParrySweep) {
      return { parried: false, interrupted: false };
    }
    if (!this.isAngleInParryLane(rimAngleDeg)) {
      return { parried: false, interrupted: false };
    }
    if (isEmberStrike) {
      this._setPhase(
        BossPhase.Recovery,
        this.bossDef.recoveryDurationSec ?? 1.20
      );
      this.triggerFlinch();
      return { parried: false, interrupted: true };
    }
    this.onEvent({
      type: "OnBossParriedBlade",
      bossId: this.bossDef.id,
      rimAngleDeg,
    });
    return { parried: true, interrupted: false };
  }

  triggerFlinch() {
    if (this.phase === BossPhase.Defeated) return;
    this.flinchTimer = 0.22;
    this.onEvent({
      type: "OnBossFlinched",
      bossId: this.bossDef.id,
    });
  }

  markDefeated() {
    this.phase = BossPhase.Defeated;
    this.phaseTimer = 0;
    this.onEvent({
      type: "OnBossDefeated",
      bossId: this.bossDef.id,
    });
  }
}
