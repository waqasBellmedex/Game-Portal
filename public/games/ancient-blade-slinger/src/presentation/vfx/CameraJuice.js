import * as THREE from "three";

/**
 * Portrait 9:16 camera rig (`FOV 42°`), hit-stop, directional shake, and `0.25x` Kill-Cam (`FEAT-008`).
 * Always guarantees `timeScale = 1.0` restoration on pause or focus loss.
 */
export class CameraJuice {
  constructor(camera, juiceConfig) {
    this.camera = camera;
    this.cfg = juiceConfig;
    this.basePos = new THREE.Vector3(0, 0.2, 11.0);
    this.lookTarget = new THREE.Vector3(0, 0.45, 0);
    this.baseFov = juiceConfig.cameraFov ?? 42;

    this.timeScale = 1.0;
    this.hitStopTimer = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.zPunch = 0;
    this.killCamActive = false;
    this.killCamRealElapsed = 0;
    this.screenShakeEnabled = true;

    this.reset();
  }

  setScreenShakeEnabled(enabled) {
    this.screenShakeEnabled = Boolean(enabled);
    if (!this.screenShakeEnabled) {
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
    }
  }

  triggerWoodImpact() {
    this.hitStopTimer = Math.max(this.hitStopTimer, this.cfg.woodHitStopSec ?? 0.035);
    this.zPunch = Math.max(this.zPunch, this.cfg.woodCameraPunch ?? 0.08);
  }

  triggerArmorOrParryClash() {
    this.hitStopTimer = Math.max(this.hitStopTimer, this.cfg.ironHitStopSec ?? 0.065);
    if (this.screenShakeEnabled) {
      this.shakeTimer = 0.14;
      this.shakeIntensity = this.cfg.ironCameraShake ?? 0.18;
    }
  }

  startKillCam() {
    this.killCamActive = true;
    this.killCamRealElapsed = 0;
    this.hitStopTimer = 0;
    this.timeScale = this.cfg.killCamTimeScale ?? 0.25;
  }

  /**
   * Restores `timeScale = 1.0` and neutral framing immediately (used on pause, blur, stage load).
   */
  restoreNormalTimeAndFraming() {
    this.killCamActive = false;
    this.killCamRealElapsed = 0;
    this.hitStopTimer = 0;
    this.timeScale = 1.0;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.basePos);
    this.camera.lookAt(this.lookTarget);
    this.camera.rotation.z = 0;
  }

  reset() {
    this.zPunch = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.restoreNormalTimeAndFraming();
  }

  update(realDt) {
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - realDt);
      this.timeScale = 0;
    } else if (this.killCamActive) {
      this.killCamRealElapsed += realDt;
      const total = this.cfg.killCamDurationRealSec ?? 0.65;
      const p = Math.min(1, this.killCamRealElapsed / total);
      const targetScale = this.cfg.killCamTimeScale ?? 0.25;
      this.timeScale = p < 0.72 ? targetScale : targetScale + (1 - targetScale) * ((p - 0.72) / 0.28);

      const zoomRatio = Math.sin(p * Math.PI);
      const targetFov = this.cfg.killCamFov ?? 36;
      this.camera.fov = THREE.MathUtils.lerp(this.baseFov, targetFov, zoomRatio);
      this.camera.updateProjectionMatrix();

      this.camera.position.set(
        this.basePos.x,
        this.basePos.y + 0.55 * zoomRatio,
        this.basePos.z - 1.35 * zoomRatio
      );
      this.camera.lookAt(0, 2.1, 0);
      this.camera.rotation.z = THREE.MathUtils.degToRad((this.cfg.killCamRollDeg ?? 8) * zoomRatio);

      if (p >= 1) {
        this.restoreNormalTimeAndFraming();
      }
      return this.timeScale;
    } else {
      this.timeScale = 1.0;
    }

    // Spring Z-punch and directional shake
    this.zPunch = THREE.MathUtils.lerp(this.zPunch, 0, Math.min(1, realDt * 18));
    let sx = 0;
    let sy = 0;
    if (this.shakeTimer > 0 && this.screenShakeEnabled) {
      this.shakeTimer = Math.max(0, this.shakeTimer - realDt);
      const decay = this.shakeTimer / 0.14;
      sx = (Math.random() - 0.5) * 2 * this.shakeIntensity * decay;
      sy = (Math.random() - 0.5) * 2 * this.shakeIntensity * decay;
    }

    this.camera.position.set(
      this.basePos.x + sx,
      this.basePos.y + sy,
      this.basePos.z - this.zPunch
    );
    this.camera.lookAt(this.lookTarget);
    this.camera.rotation.z = 0;

    return this.timeScale;
  }
}
