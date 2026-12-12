import { buildThrowTrajectory, clamp } from "./CurveMath.mjs";

/**
 * Pure input state machine for hybrid Tap-Straight / Drag-Curve slinging (Core).
 */
export class ThrowPlanner {
  /**
   * @param {object} balance BalanceConfig.json
   * @param {boolean} screenYDown true when screen Y increases downward (browser), false for bottom-up
   */
  constructor(balance, screenYDown = true) {
    this.balance = balance;
    this.screenYDown = screenYDown;
    this.resetPointer();
  }

  resetPointer() {
    this.activePointerId = null;
    this.isDown = false;
    this.hasEnteredAim = false;
    this.isAiming = false;
    this.isCanceled = false;
    this.startPos = { x: 0, y: 0 };
    this.currentPos = { x: 0, y: 0 };
  }

  _scaleFactor(viewportHeight) {
    const h = Math.max(1, viewportHeight || this.balance.input.referenceHeight);
    return this.balance.input.referenceHeight / h;
  }

  _pullDownPx(x, y, viewportHeight) {
    const scale = this._scaleFactor(viewportHeight);
    const dy = this.screenYDown
      ? y - this.startPos.y
      : this.startPos.y - y;
    return dy * scale;
  }

  _isTopHudRegion(y, viewportHeight) {
    const h = Math.max(1, viewportHeight || this.balance.input.referenceHeight);
    const ratioFromBottom = this.screenYDown ? (h - y) / h : y / h;
    return ratioFromBottom > this.balance.input.topHudLockRatio;
  }

  onPointerDown({ pointerId = 0, x, y, viewportHeight }) {
    if (this.isDown) {
      return { ignored: true, reason: "secondary_pointer" };
    }
    if (this._isTopHudRegion(y, viewportHeight)) {
      return { ignored: true, reason: "top_hud_bar" };
    }
    this.activePointerId = pointerId;
    this.isDown = true;
    this.hasEnteredAim = false;
    this.isAiming = false;
    this.isCanceled = false;
    this.startPos = { x, y };
    this.currentPos = { x, y };
    return { state: "PointerDown" };
  }

  onPointerMove({
    pointerId = 0,
    x,
    y,
    viewportHeight,
    curveMult = 1.0,
    invertCurveDrag = false,
  }) {
    if (!this.isDown || pointerId !== this.activePointerId) {
      return null;
    }
    this.currentPos = { x, y };
    const pullPx = this._pullDownPx(x, y, viewportHeight);
    const inp = this.balance.input;

    if (pullPx >= inp.dragThresholdPx) {
      this.hasEnteredAim = true;
      this.isAiming = true;
      this.isCanceled = false;
    } else if (this.hasEnteredAim && pullPx < inp.cancelPullPx) {
      this.isAiming = false;
      this.isCanceled = true;
      return { state: "Canceled", pullPx };
    }

    if (!this.isAiming) {
      return { state: "PointerDown", pullPx };
    }

    const scale = this._scaleFactor(viewportHeight);
    const rawSteer = ((this.startPos.x - x) * scale) / inp.maxSteerDragPx;
    const steer = clamp(invertCurveDrag ? -rawSteer : rawSteer, -1, 1);

    const trajectory = buildThrowTrajectory({
      steer,
      isCurved: true,
      physics: this.balance.physics,
      maxCurveAngleDeg: inp.maxCurveAngleDeg,
      curveMult,
    });

    return { state: "AimingCurve", pullPx, trajectory };
  }

  onPointerUp({
    pointerId = 0,
    x,
    y,
    viewportHeight,
    curveMult = 1.0,
    invertCurveDrag = false,
  }) {
    if (!this.isDown || pointerId !== this.activePointerId) {
      return { action: "none" };
    }
    const pullPx = this._pullDownPx(x, y, viewportHeight);
    const scale = this._scaleFactor(viewportHeight);
    const inp = this.balance.input;
    const startX = this.startPos.x;
    const wasEnteredAim = this.hasEnteredAim;
    const wasCanceled = this.isCanceled;
    this.resetPointer();

    if (wasCanceled || (wasEnteredAim && pullPx < inp.cancelPullPx)) {
      return { action: "cancel", pullPx };
    }
    if (this._isTopHudRegion(y, viewportHeight)) {
      return { action: "cancel", reason: "released_in_top_hud" };
    }

    if (pullPx >= inp.dragThresholdPx) {
      const rawSteer = ((startX - x) * scale) / inp.maxSteerDragPx;
      const steer = clamp(invertCurveDrag ? -rawSteer : rawSteer, -1, 1);
      const trajectory = buildThrowTrajectory({
        steer,
        isCurved: true,
        physics: this.balance.physics,
        maxCurveAngleDeg: inp.maxCurveAngleDeg,
        curveMult,
      });
      return { action: "fire", trajectory };
    }

    const trajectory = buildThrowTrajectory({
      steer: 0,
      isCurved: false,
      physics: this.balance.physics,
      maxCurveAngleDeg: inp.maxCurveAngleDeg,
      curveMult: 1.0,
    });
    return { action: "fire", trajectory };
  }

  onFocusLost() {
    if (!this.isDown) return false;
    this.resetPointer();
    return true;
  }
}
