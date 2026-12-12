import * as THREE from "three";

const MAT_STEEL = new THREE.MeshStandardMaterial({
  color: 0xd0dce8,
  metalness: 0.78,
  roughness: 0.24,
});
const MAT_DARK_STEEL = new THREE.MeshStandardMaterial({
  color: 0x3b4252,
  metalness: 0.72,
  roughness: 0.32,
});
const MAT_GOLD = new THREE.MeshStandardMaterial({
  color: 0xf2b63d,
  metalness: 0.82,
  roughness: 0.22,
});
const MAT_OAK = new THREE.MeshStandardMaterial({
  color: 0x6e472b,
  roughness: 0.78,
  metalness: 0.08,
});
const MAT_CRIMSON = new THREE.MeshStandardMaterial({
  color: 0xb91c1c,
  roughness: 0.45,
  metalness: 0.25,
});
const MAT_ICE = new THREE.MeshStandardMaterial({
  color: 0x7ce0ff,
  emissive: 0x0ea5e9,
  emissiveIntensity: 0.55,
  metalness: 0.65,
  roughness: 0.2,
});
const MAT_EMERALD = new THREE.MeshStandardMaterial({
  color: 0x34d399,
  emissive: 0x059669,
  emissiveIntensity: 0.45,
  metalness: 0.5,
  roughness: 0.25,
});
const MAT_EMBER_AURA = new THREE.MeshBasicMaterial({
  color: 0xff6b1a,
  transparent: true,
  opacity: 0.78,
});

function addEmberAura(root) {
  const aura = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.95, 7),
    MAT_EMBER_AURA
  );
  aura.position.y = 0.25;
  aura.visible = false;
  aura.name = "emberAura";
  root.add(aura);
  return aura;
}

/**
 * Builds sculpted Stylized Painted 3D meshes for BLADE-001..010 (`DOC-004`, `DOC-009`).
 */
export function createBladeMesh(bladeId) {
  const root = new THREE.Group();
  const model = new THREE.Group();
  root.add(model);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.052, 0.28, 8), MAT_OAK);
  grip.position.y = -0.22;
  model.add(grip);

  switch (bladeId) {
    case "BLADE-002": {
      // Spartan Kopis: recurved bronze belly blade
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.07), MAT_GOLD);
      guard.position.y = -0.07;
      model.add(guard);
      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.28, 0.03), MAT_STEEL);
      lower.position.set(0.02, 0.08, 0);
      lower.rotation.z = -0.14;
      model.add(lower);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 4), MAT_GOLD);
      tip.scale.set(1.1, 1, 0.25);
      tip.position.set(-0.02, 0.33, 0);
      tip.rotation.z = 0.2;
      model.add(tip);
      break;
    }
    case "BLADE-003": {
      // Iron Francisca: curved throwing axe
      grip.scale.set(1.15, 1.45, 1.15);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.05), MAT_DARK_STEEL);
      head.position.set(0.11, 0.14, 0);
      head.rotation.z = 0.2;
      model.add(head);
      const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 8, 1, false, 0, Math.PI), MAT_STEEL);
      edge.rotation.x = Math.PI / 2;
      edge.rotation.z = -Math.PI * 0.35;
      edge.position.set(0.22, 0.16, 0);
      model.add(edge);
      break;
    }
    case "BLADE-004": {
      // Persian Khanjar: golden hilt & curved S-blade
      const guard = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 6, 12, Math.PI), MAT_GOLD);
      guard.position.y = -0.07;
      model.add(guard);
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.56, 4), MAT_GOLD);
      blade.scale.set(1, 1, 0.28);
      blade.position.set(0.03, 0.2, 0);
      blade.rotation.z = -0.18;
      model.add(blade);
      break;
    }
    case "BLADE-005": {
      // Viking Seax: broken-back ice-runed blade
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.07), MAT_DARK_STEEL);
      guard.position.y = -0.08;
      model.add(guard);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 0.035), MAT_STEEL);
      body.position.y = 0.12;
      model.add(body);
      const rune = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.042), MAT_ICE);
      rune.position.y = 0.13;
      model.add(rune);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.22, 4), MAT_STEEL);
      tip.scale.set(1, 1, 0.3);
      tip.position.y = 0.38;
      model.add(tip);
      break;
    }
    case "BLADE-006": {
      // Damascus Throwing Knife: slender diamond stiletto
      const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.06), MAT_GOLD);
      bolster.position.y = -0.08;
      model.add(bolster);
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.62, 4), MAT_STEEL);
      blade.scale.set(1, 1, 0.32);
      blade.position.y = 0.22;
      model.add(blade);
      break;
    }
    case "BLADE-007": {
      // Shinobi Kunai: diamond head + finger ring
      grip.material = MAT_CRIMSON;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 6, 12), MAT_DARK_STEEL);
      ring.position.y = -0.4;
      model.add(ring);
      const spear = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), MAT_DARK_STEEL);
      spear.scale.set(0.95, 2.35, 0.32);
      spear.position.y = 0.18;
      model.add(spear);
      break;
    }
    case "BLADE-008": {
      // Celtic Twin-Fang: split twin prongs + emerald core
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), MAT_EMERALD);
      gem.position.y = -0.06;
      model.add(gem);
      for (const sx of [-0.065, 0.065]) {
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.52, 4), MAT_STEEL);
        fang.scale.set(1, 1, 0.32);
        fang.position.set(sx, 0.2, 0);
        fang.rotation.z = sx > 0 ? -0.08 : 0.08;
        model.add(fang);
      }
      break;
    }
    case "BLADE-009": {
      // Sun-Forged Khopesh: radiant golden sickle
      const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 8), MAT_GOLD);
      guard.position.y = -0.07;
      model.add(guard);
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.25, 0.03), MAT_GOLD);
      shaft.position.y = 0.07;
      model.add(shaft);
      const sickle = new THREE.Mesh(
        new THREE.TorusGeometry(0.17, 0.042, 6, 14, Math.PI * 1.05),
        MAT_GOLD
      );
      sickle.position.set(0.06, 0.28, 0);
      sickle.rotation.z = -0.45;
      model.add(sickle);
      break;
    }
    case "BLADE-010": {
      // Dragonbone Tanto: obsidian steel + crimson spine
      const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 8), MAT_GOLD);
      tsuba.position.y = -0.07;
      model.add(tsuba);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.48, 0.03), MAT_DARK_STEEL);
      blade.position.y = 0.18;
      model.add(blade);
      const flameEdge = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.48, 0.038), MAT_CRIMSON);
      flameEdge.position.set(0.042, 0.18, 0);
      model.add(flameEdge);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.18, 4), MAT_STEEL);
      tip.scale.set(1, 1, 0.32);
      tip.position.y = 0.48;
      model.add(tip);
      break;
    }
    case "BLADE-001":
    default: {
      // Legionary Pugio: broad leaf double-edge dagger
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.07), MAT_GOLD);
      guard.position.y = -0.07;
      model.add(guard);
      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), MAT_GOLD);
      pommel.position.y = -0.37;
      model.add(pommel);
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.54, 4), MAT_STEEL);
      blade.scale.set(1, 1, 0.28);
      blade.position.y = 0.21;
      model.add(blade);
      break;
    }
  }

  addEmberAura(root);
  root.userData.model = model;
  root.userData.bladeId = bladeId;
  return root;
}

/**
 * Distinct archetype in-flight spin profile (`DOC-009`).
 */
export function applyBladeSpin(bladeMesh, spinProfile, dt) {
  const m = bladeMesh.userData.model || bladeMesh;
  switch (spinProfile) {
    case "end_over_end":
      m.rotation.z += dt * 19;
      break;
    case "sweeping_arc":
    case "crescent_lateral":
    case "solar_crescent":
      m.rotation.z += dt * 15;
      m.rotation.y += dt * 10;
      break;
    case "ring_spin":
    case "needle_spiral":
    case "dual_spiral":
    case "dragon_spiral":
      m.rotation.y += dt * 26;
      break;
    case "heavy_axial":
      m.rotation.y += dt * 12;
      break;
    default:
      m.rotation.y += dt * 18;
      break;
  }
}
