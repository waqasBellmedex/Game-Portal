import * as THREE from "three";
import { GLTFLoader } from "/vendor/three-0.159/loaders/GLTFLoader.js";
import * as SkeletonUtils from "/vendor/three-0.159/utils/SkeletonUtils.js";
import { MeshoptDecoder } from "/vendor/three-0.159/libs/meshopt_decoder.module.js";
import { GAME_CONFIG } from "./config.js";

/**
 * Loads CC0 GLB models with Meshopt compression support, normalizes scale/grounding,
 * and caches templates + animations for fast cloning.
 */
export class AssetLibrary {
  constructor() {
    this.templates = new Map();
    this.loader = new GLTFLoader();
    this.ready = false;
  }

  async preloadAll(onProgress) {
    await MeshoptDecoder.ready;
    this.loader.setMeshoptDecoder(MeshoptDecoder);

    const entries = Object.entries(GAME_CONFIG.models);
    let loaded = 0;

    await Promise.all(
      entries.map(async ([key, meta]) => {
        try {
          const gltf = await this.loader.loadAsync(meta.url);
          const root = gltf.scene;
          this._normalizeModel(root, meta.height);
          this.templates.set(key, {
            scene: root,
            animations: gltf.animations || [],
          });
        } catch (err) {
          console.warn(`Fallback geometry used for '${key}':`, err);
        } finally {
          loaded += 1;
          if (onProgress) onProgress(loaded / entries.length);
        }
      })
    );

    this.ready = true;
  }

  _normalizeModel(root, targetHeight) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    box.getSize(size);

    if (size.y > 0.001 && targetHeight) {
      const scale = targetHeight / size.y;
      root.scale.multiplyScalar(scale);
    }

    root.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(root);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= scaledBox.min.y;

    root.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
  }

  spawn(key) {
    const entry = this.templates.get(key);
    if (!entry) {
      const fallback = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 0.8, 0.8),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b })
      );
      fallback.position.y = 0.4;
      fallback.castShadow = true;
      return { scene: fallback, animations: [] };
    }

    const hasSkinned = entry.animations.length > 0;
    const clone = hasSkinned
      ? SkeletonUtils.clone(entry.scene)
      : entry.scene.clone(true);

    return { scene: clone, animations: entry.animations };
  }
}
