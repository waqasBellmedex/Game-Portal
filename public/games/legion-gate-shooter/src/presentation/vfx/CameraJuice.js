import * as THREE from "three";

/**
 * Elevated angled chase camera (`FOV 44°`) + `70 ms` hit shake + `0.25x` Slow-Mo Titan Finisher (`FEAT-008`).
 */
export class CameraJuice {
  constructor(camera, juiceConfig) {
    this.camera = camera;
    this.cfg = juiceConfig;
    this.basePos = new THREE.Vector3(0, 10.6, -13.5);
    this.baseLook = new THREE.Vector3(0, 2.0, 9.2);
    this.baseFov = juiceConfig.cameraFov ?? 44;

    this.timeScale = 1.0;
    this.shakeTimer = 0;
    this.screenShakeEnabled = true;
    this.slowMoActive = false;
    this.slowMoElapsed = 0;
    this.bossTargetZ = 10;

    this.restoreNormalTimeAndFraming();
  }

  setScreenShakeEnabled(enabled) {
    this.screenShakeEnabled = Boolean(enabled);
    if (!this.screenShakeEnabled) this.shakeTimer = 0;
  }

  triggerSquadDamageShake() {
    if (this.screenShakeEnabled) {
      this.shakeTimer = this.cfg.squadHitShakeSec ?? 0.07;
    }
  }

  startBossFinisher(bossZ = 10) {
    this.slowMoActive = true;
    this.slowMoElapsed = 0;
    this.bossTargetZ = bossZ;
    this.timeScale = this.cfg.killSlowMoScale ?? 0.25;
  }

  restoreNormalTimeAndFraming() {
    this.slowMoActive = false;
    this.slowMoElapsed = 0;
    this.timeScale = 1.0;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.basePos);
    this.camera.lookAt(this.baseLook);
  }

  update(realDt, squadX = 0) {
    if (this.slowMoActive) {
      this.slowMoElapsed += realDt;
      const total = this.cfg.killSlowMoRealSec ?? 0.75;
      const p = Math.min(1, this.slowMoElapsed / total);
      const scale = this.cfg.killSlowMoScale ?? 0.25;
      this.timeScale = p < 0.75 ? scale : scale + (1 - scale) * ((p - 0.75) / 0.25);

      const zoomWave = Math.sin(p * Math.PI);
      this.camera.fov = THREE.MathUtils.lerp(this.baseFov, this.baseFov * 0.82, zoomWave);
      this.camera.updateProjectionMatrix();
      this.camera.position.set(
        squadX * 0.2,
        this.basePos.y - 2.2 * zoomWave,
        this.basePos.z + 3.8 * zoomWave
      );
      this.camera.lookAt(0, 1.8, this.bossTargetZ);

      if (p >= 1) {
        this.restoreNormalTimeAndFraming();
      }
      return this.timeScale;
    }

    this.timeScale = 1.0;
    let sx = 0;
    let sy = 0;
    if (this.shakeTimer > 0 && this.screenShakeEnabled) {
      this.shakeTimer = Math.max(0, this.shakeTimer - realDt);
      sx = (Math.random() - 0.5) * 0.35;
      sy = (Math.random() - 0.5) * 0.25;
    }

    const followX = squadX * 0.22;
    this.camera.position.set(
      THREE.MathUtils.lerp(this.camera.position.x, followX, Math.min(1, realDt * 8)) + sx,
      this.basePos.y + sy,
      this.basePos.z
    );
    this.camera.lookAt(followX * 0.65, this.baseLook.y, this.baseLook.z);
    return this.timeScale;
  }
}
