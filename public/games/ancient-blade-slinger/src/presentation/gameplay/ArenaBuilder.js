import * as THREE from "three";
import {
  getArenaFloorTexture,
  getContactShadowTexture,
  getGlowHaloTexture,
  getStoneWallTexture,
} from "../vfx/PaintedTextures.js";

/**
 * Stylized Painted 3D Arenas for Chapters 1-5 (`ZONE-001..005`) with shared braziers (`<= 35` draw calls).
 */
export class ArenaBuilder {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.flames = [];
    this.embers = [];
    this.brazierLights = [];
    this.dirLight = null;
    this.hemiLight = null;
    this.lightningTimer = 0;
    this.currentTheme = null;
    this.zoneGroups = new Map();

    this._setupLights();
    this._setupBraziers();
    this._buildAllZones();
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xffe7c2, 0x241d2e, 0.85);
    this.root.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff1d6, 1.35);
    this.dirLight.position.set(-4, 8, 6);
    this.root.add(this.dirLight);

    const rimLight = new THREE.DirectionalLight(0xff8c42, 0.75);
    rimLight.position.set(4, 5, -6);
    this.root.add(rimLight);
  }

  _setupBraziers() {
    const bowlMat = new THREE.MeshStandardMaterial({
      color: 0x3b2f2f,
      roughness: 0.75,
      metalness: 0.45,
    });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff6b1a,
    });
    const innerFlameMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
    });

    const positions = [
      new THREE.Vector3(-2.85, -0.5, -2.2),
      new THREE.Vector3(2.85, -0.5, -2.2),
    ];

    for (const pos of positions) {
      const stand = new THREE.Group();
      stand.position.copy(pos);

      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.28, 2.4, 8),
        bowlMat
      );
      pillar.position.y = -1.2;
      stand.add(pillar);

      const basin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.24, 0.36, 8),
        bowlMat
      );
      basin.position.y = 0.1;
      stand.add(basin);

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.85, 7),
        flameMat
      );
      flame.position.y = 0.65;
      stand.add(flame);

      const core = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.5, 6),
        innerFlameMat
      );
      core.position.y = 0.52;
      stand.add(core);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: getGlowHaloTexture("#ff7b24"),
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
        })
      );
      halo.position.set(0, 0.72, 0.1);
      halo.scale.set(2.1, 2.1, 1);
      stand.add(halo);

      const light = new THREE.PointLight(0xff6b1a, 1.8, 12, 1.4);
      light.position.set(0, 0.9, 0.35);
      stand.add(light);

      this.flames.push({ flame, core, halo, seed: pos.x * 1.7 });
      this.brazierLights.push(light);
      this.root.add(stand);
    }

    // Floating shared ambient ember motes
    const emberGeo = new THREE.OctahedronGeometry(0.055, 0);
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xff9e1a });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(emberGeo, emberMat);
      m.position.set(
        (Math.random() - 0.5) * 6.5,
        -3.5 + Math.random() * 8.0,
        -1.5 - Math.random() * 4.0
      );
      m.userData = {
        speed: 0.45 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2,
      };
      this.embers.push(m);
      this.root.add(m);
    }
  }

  _buildAllZones() {
    this.zoneGroups.set("sandstone", this._buildColosseum());
    this.zoneGroups.set("spartan", this._buildSpartanGate());
    this.zoneGroups.set("persian", this._buildPersianCitadel());
    this.zoneGroups.set("viking", this._buildVikingFjord());
    this.zoneGroups.set("obsidian", this._buildObsidianCourtyard());

    for (const grp of this.zoneGroups.values()) {
      grp.visible = false;
      this.root.add(grp);
    }
    this.setTheme("sandstone");
  }

  _buildColosseum() {
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({
      map: getStoneWallTexture("#cca66b", "#6f502a"),
      roughness: 0.85,
    });
    const darkStone = new THREE.MeshStandardMaterial({
      map: getStoneWallTexture("#9a7545", "#523a1d"),
      roughness: 0.9,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      map: getArenaFloorTexture("#c99d62", "#7a582f"),
      roughness: 0.92,
    });

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 8.2, 0.5, 24), floorMat);
    floor.position.set(0, -2.5, -2.6);
    g.add(floor);

    // Contact shadow beneath floating shield
    const shieldShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.25),
      new THREE.MeshBasicMaterial({
        map: getContactShadowTexture(),
        transparent: true,
        depthWrite: false,
      })
    );
    shieldShadow.rotation.x = -Math.PI / 2;
    shieldShadow.position.set(0, -2.24, 0.0);
    g.add(shieldShadow);

    // Back Colosseum tiered wall + iron gate
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 7.0), darkStone);
    backWall.position.set(0, 1.2, -6.4);
    g.add(backWall);

    for (const sx of [-3.3, -1.7, 1.7, 3.3]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 6.2, 10), stone);
      col.position.set(sx, 0.6, -5.4);
      g.add(col);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.35, 0.95), darkStone);
      cap.position.set(sx, 3.8, -5.4);
      g.add(cap);
    }
    for (const ax of [-2.5, 0, 2.5]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.24, 6, 14, Math.PI), stone);
      arch.position.set(ax, 3.35, -5.3);
      g.add(arch);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.85, 1.1), darkStone);
    lintel.position.set(0, 4.45, -5.4);
    g.add(lintel);
    return g;
  }

  _buildSpartanGate() {
    const g = new THREE.Group();
    const bronze = new THREE.MeshStandardMaterial({
      map: getStoneWallTexture("#b48440", "#5e4118"),
      metalness: 0.45,
      roughness: 0.48,
    });
    const slate = new THREE.MeshStandardMaterial({
      map: getArenaFloorTexture("#58463e", "#2b211c"),
      roughness: 0.88,
    });
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.7 });

    const floor = new THREE.Mesh(new THREE.BoxGeometry(14, 0.5, 10), slate);
    floor.position.set(0, -2.5, -2.6);
    g.add(floor);

    for (const sx of [-3.1, 3.1]) {
      const gatePillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 6.6, 0.85), bronze);
      gatePillar.position.set(sx, 0.8, -5.0);
      g.add(gatePillar);

      const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 3.2), bannerMat);
      banner.position.set(sx * 0.72, 2.3, -4.7);
      banner.material.side = THREE.DoubleSide;
      g.add(banner);
    }
    const crestBeam = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.75, 1.0), bronze);
    crestBeam.position.set(0, 4.2, -5.0);
    g.add(crestBeam);
    return g;
  }

  _buildPersianCitadel() {
    const g = new THREE.Group();
    const crimsonSand = new THREE.MeshStandardMaterial({
      map: getArenaFloorTexture("#752e3f", "#3a121b"),
      roughness: 0.78,
    });
    const goldTrim = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.65, roughness: 0.35 });
    const lanternMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 0.5, 12), crimsonSand);
    floor.position.set(0, -2.5, -2.6);
    g.add(floor);

    const arch = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.38, 8, 20, Math.PI), goldTrim);
    arch.position.set(0, 0.8, -5.2);
    g.add(arch);

    for (const sx of [-2.4, 2.4]) {
      const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), lanternMat);
      lantern.position.set(sx, 3.4, -4.4);
      g.add(lantern);
    }
    return g;
  }

  _buildVikingFjord() {
    const g = new THREE.Group();
    const deckOak = new THREE.MeshStandardMaterial({
      map: getArenaFloorTexture("#4e3829", "#241911"),
      roughness: 0.88,
    });
    const frostIron = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.55, roughness: 0.45 });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 9), deckOak);
    deck.position.set(0, -2.5, -2.6);
    g.add(deck);

    for (const sx of [-3.2, -1.6, 1.6, 3.2]) {
      const mastRib = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.8, 0.45), deckOak);
      mastRib.position.set(sx, 0.2, -5.1);
      g.add(mastRib);
      const bossRim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 10), frostIron);
      bossRim.rotation.x = Math.PI / 2;
      bossRim.position.set(sx, 1.4, -4.85);
      g.add(bossRim);
    }
    return g;
  }

  _buildObsidianCourtyard() {
    const g = new THREE.Group();
    const obsidian = new THREE.MeshStandardMaterial({
      map: getStoneWallTexture("#242838", "#0e1017"),
      roughness: 0.45,
      metalness: 0.35,
    });
    const lacquerRed = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55 });
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xff4d1a });

    const floor = new THREE.Mesh(new THREE.BoxGeometry(14, 0.5, 10), obsidian);
    floor.position.set(0, -2.5, -2.6);
    g.add(floor);

    for (const sx of [-2.8, 2.8]) {
      const toriiCol = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 6.2, 10), lacquerRed);
      toriiCol.position.set(sx, 0.8, -5.2);
      g.add(toriiCol);
    }
    const kasagi = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.45, 0.75), obsidian);
    kasagi.position.set(0, 4.1, -5.2);
    g.add(kasagi);
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.32, 0.5), lacquerRed);
    nuki.position.set(0, 3.3, -5.2);
    g.add(nuki);

    const moonHalo = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), emberMat);
    moonHalo.position.set(0, 2.5, -6.8);
    g.add(moonHalo);
    return g;
  }

  setTheme(theme) {
    if (this.currentTheme === theme) return;
    this.currentTheme = theme;
    for (const [key, grp] of this.zoneGroups.entries()) {
      grp.visible = key === theme;
    }

    const skyColors = {
      sandstone: 0x2b1d14,
      spartan: 0x29161b,
      persian: 0x201226,
      viking: 0x101c2b,
      obsidian: 0x111218,
    };
    const bgHex = skyColors[theme] ?? 0x181a20;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, 0.042);

    this.dirLight.color.setHex(
      theme === "viking" ? 0xa5d8ff : theme === "obsidian" ? 0xffb3a7 : 0xfff0d1
    );
  }

  update(realDt, elapsed) {
    for (const f of this.flames) {
      const flicker =
        1 + 0.14 * Math.sin(elapsed * 13 + f.seed) + 0.08 * Math.cos(elapsed * 21 + f.seed);
      f.flame.scale.set(1, flicker, 1);
      f.core.scale.set(1, 0.9 + 0.2 * flicker, 1);
      if (f.halo) {
        f.halo.material.opacity = 0.68 + 0.16 * Math.sin(elapsed * 15 + f.seed);
        const hs = 2.0 + 0.22 * flicker;
        f.halo.scale.set(hs, hs, 1);
      }
    }
    for (let i = 0; i < this.brazierLights.length; i++) {
      this.brazierLights[i].intensity =
        1.7 + 0.35 * Math.sin(elapsed * 14 + i * 2.1);
    }

    for (const m of this.embers) {
      m.position.y += m.userData.speed * realDt;
      m.position.x += Math.sin(elapsed * 1.8 + m.userData.phase) * 0.22 * realDt;
      if (m.position.y > 4.8) {
        m.position.y = -3.4;
      }
    }

    if (this.currentTheme === "viking") {
      this.lightningTimer -= realDt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 4.2 + Math.random() * 4.0;
        this.dirLight.intensity = 2.6;
      } else {
        this.dirLight.intensity = THREE.MathUtils.lerp(this.dirLight.intensity, 1.3, realDt * 7);
      }
    } else {
      this.dirLight.intensity = 1.35;
    }
  }
}
