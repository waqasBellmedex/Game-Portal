import * as THREE from "three";
import { getBridgeDeckTexture, getSkyBackdropTexture } from "../vfx/BridgeTextures.js";

/**
 * High-Craft Sky-Bridge Environment (`ZONE-001..004`) with Painted Horizon,
 * Citadel Skyline, Energy Guardrails, & Split-Lane Center Divider Beam.
 */
export class BridgeBuilder {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);

    this.currentTheme = null;
    this.scrollOffset = 0;
    this.deckTex = getBridgeDeckTexture("outpost");

    this._setupLights();
    this._setupSkyAndSkyline();
    this._setupBridgeGeometry();
    this.setTheme("outpost");
  }

  _setupLights() {
    this.hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.05);
    this.root.add(this.hemi);

    this.dirLight = new THREE.DirectionalLight(0xfffbeb, 1.55);
    this.dirLight.position.set(-7, 15, -9);
    this.root.add(this.dirLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    this.rimLight.position.set(7, 9, 14);
    this.root.add(this.rimLight);
  }

  _setupSkyAndSkyline() {
    // Painted Sky Backdrop Plane behind horizon (fog-exempt so horizon glow stays crisp)
    this.skyMat = new THREE.MeshBasicMaterial({
      map: getSkyBackdropTexture("outpost"),
      fog: false,
      depthWrite: false,
    });
    const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(130, 44), this.skyMat);
    skyPlane.position.set(0, 5.2, 54);
    skyPlane.rotation.x = 0.04;
    this.root.add(skyPlane);

    // Distant Citadel Skyline & Floating Orbital Towers
    this.citadelGroup = new THREE.Group();
    this.citadelGroup.position.set(0, -4.5, 43);
    this.towerMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x1e293b,
      emissiveIntensity: 0.45,
      roughness: 0.6,
      metalness: 0.4,
      fog: false,
    });
    this.towerGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, fog: false });

    const spires = [
      { x: -16, y: 8, w: 3.4, h: 20 },
      { x: -10.5, y: 11, w: 2.8, h: 26 },
      { x: -5.8, y: 9.5, w: 2.2, h: 21 },
      { x: 5.8, y: 9.5, w: 2.2, h: 21 },
      { x: 10.5, y: 12, w: 3.0, h: 28 },
      { x: 16.5, y: 7.5, w: 3.6, h: 19 },
    ];
    for (const s of spires) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, 2.5), this.towerMat);
      m.position.set(s.x, s.y, 0);
      this.citadelGroup.add(m);

      const spireCap = new THREE.Mesh(new THREE.ConeGeometry(s.w * 0.55, 3.6, 4), this.towerMat);
      spireCap.position.set(s.x, s.y + s.h * 0.5 + 1.8, 0);
      spireCap.rotation.y = Math.PI * 0.25;
      this.citadelGroup.add(spireCap);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, s.h * 0.72, 0.2), this.towerGlowMat);
      strip.position.set(s.x, s.y, -1.3);
      this.citadelGroup.add(strip);
    }

    // Colossal Horizon Gate Archway framing the end of the bridge
    for (const sx of [-4.4, 4.4]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.7, 13, 2.2), this.towerMat);
      p.position.set(sx, 6.2, -10);
      this.citadelGroup.add(p);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 11.5, 0.22), this.towerGlowMat);
      trim.position.set(sx > 0 ? sx - 0.85 : sx + 0.85, 6.2, -11.1);
      this.citadelGroup.add(trim);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.9, 2.4), this.towerMat);
    header.position.set(0, 12.6, -10);
    this.citadelGroup.add(header);
    const headerCore = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.35, 0.3), this.towerGlowMat);
    headerCore.position.set(0, 12.1, -11.2);
    this.citadelGroup.add(headerCore);

    this.root.add(this.citadelGroup);
  }

  _setupBridgeGeometry() {
    this.deckMat = new THREE.MeshStandardMaterial({
      map: this.deckTex,
      roughness: 0.55,
      metalness: 0.35,
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.64, 48), this.deckMat);
    deck.position.set(0, -0.34, 14);
    this.root.add(deck);

    // Underside structural steel girders flanking the sky bridge
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.72, roughness: 0.4 });
    const underHull = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.4, 48), hullMat);
    underHull.position.set(0, -1.35, 14);
    this.root.add(underHull);

    // Continuous glowing Split-Lane Center Divider Beam along X = 0
    this.centerBeamMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.9,
    });
    const centerBeam = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 48), this.centerBeamMat);
    centerBeam.position.set(0, 0.02, 14);
    this.root.add(centerBeam);

    // Glowing Side Energy Guardrails (steel curb + translucent energy barrier + top rail)
    this.railMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.8,
      roughness: 0.25,
    });
    this.energyRailMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    this.beaconMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });

    for (const sx of [-3.98, 3.98]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 48), this.railMat);
      curb.position.set(sx, 0.12, 14);
      this.root.add(curb);

      const barrier = new THREE.Mesh(new THREE.PlaneGeometry(48, 0.72), this.energyRailMat);
      barrier.rotation.y = Math.PI * 0.5;
      barrier.position.set(sx, 0.68, 14);
      this.root.add(barrier);

      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 48), this.beaconMat);
      topBar.position.set(sx, 1.06, 14);
      this.root.add(topBar);
    }

    // Scrolling Sculpted Guardrail Stanchions & Bridge Under-Struts
    this.pylons = [];
    const postGeo = new THREE.CylinderGeometry(0.14, 0.2, 1.45, 8);
    const capGeo = new THREE.OctahedronGeometry(0.22, 0);
    const strutGeo = new THREE.BoxGeometry(0.5, 4.5, 0.5);
    this.pylonMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.72, roughness: 0.28 });

    for (let i = 0; i < 7; i++) {
      const z = -2 + i * 6.0;
      for (const sx of [-4.08, 4.08]) {
        const grp = new THREE.Group();
        grp.position.set(sx, 0.55, z);
        const post = new THREE.Mesh(postGeo, this.pylonMat);
        grp.add(post);
        const orb = new THREE.Mesh(capGeo, this.beaconMat);
        orb.position.y = 0.85;
        grp.add(orb);
        const strut = new THREE.Mesh(strutGeo, hullMat);
        strut.position.set(sx > 0 ? 0.3 : -0.3, -2.5, 0);
        strut.rotation.z = sx > 0 ? -0.35 : 0.35;
        grp.add(strut);
        this.root.add(grp);
        this.pylons.push(grp);
      }
    }
  }

  setTheme(theme) {
    if (this.currentTheme === theme) return;
    this.currentTheme = theme;

    this.deckTex = getBridgeDeckTexture(theme);
    this.deckMat.map = this.deckTex;
    this.deckMat.needsUpdate = true;

    this.skyMat.map = getSkyBackdropTexture(theme);
    this.skyMat.needsUpdate = true;

    const specs = {
      outpost: { sky: 0x1e3a8a, energy: 0x38bdf8, beacon: 0x7dd3fc, light: 0xfffbeb, rim: 0x38bdf8 },
      refinery: { sky: 0x3b1d36, energy: 0xf97316, beacon: 0xfdba74, light: 0xffedd5, rim: 0xf97316 },
      orbital: { sky: 0x091533, energy: 0x22d3ee, beacon: 0xa855f7, light: 0xe0e7ff, rim: 0x22d3ee },
      citadel: { sky: 0x2b0a14, energy: 0xff384c, beacon: 0xfde047, light: 0xfee2e2, rim: 0xf43f5e },
    };
    const s = specs[theme] || specs.outpost;
    this.scene.background = new THREE.Color(s.sky);
    this.scene.fog = new THREE.FogExp2(s.sky, 0.015);
    this.energyRailMat.color.setHex(s.energy);
    this.beaconMat.color.setHex(s.beacon);
    this.towerGlowMat.color.setHex(s.beacon);
    this.centerBeamMat.color.setHex(s.beacon);
    this.dirLight.color.setHex(s.light);
    this.rimLight.color.setHex(s.rim);
  }

  update(dt, scrollSpeed = 4.5, isMoving = true) {
    if (!isMoving) return;
    this.scrollOffset = (this.scrollOffset + scrollSpeed * dt) % 15.333;
    this.deckTex.offset.y = -(this.scrollOffset / 15.333);

    for (const p of this.pylons) {
      p.position.z -= scrollSpeed * dt;
      if (p.position.z < -4) p.position.z += 42;
    }
  }
}
