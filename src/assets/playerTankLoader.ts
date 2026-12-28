import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const PLAYER_TANK_PATH = '/assets/tanks/avc_mk1.glb';

/**
 * Find a node in a glTF hierarchy comparing trimmed, case-insensitive names
 * (protects against Blender exports with trailing spaces).
 */
export function findNodeByTrimmedName(
  root: THREE.Object3D,
  targetName: string,
): THREE.Object3D | null {
  const needle = targetName.trim().toLowerCase();
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    if (obj.name && obj.name.trim().toLowerCase() === needle) {
      found = obj;
    }
  });
  return found;
}

/**
 * Count total triangles across all Mesh objects under a Three.js Object3D.
 */
export function countObjectTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const geo = obj.geometry;
      if (geo.index) {
        tris += geo.index.count / 3;
      } else {
        const pos = geo.getAttribute('position');
        if (pos) tris += pos.count / 3;
      }
    }
  });
  return Math.round(tris);
}

function disposeGltfResources(root: THREE.Object3D): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh) {
      if (obj.geometry && !seenGeo.has(obj.geometry)) {
        seenGeo.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || seenMat.has(m)) continue;
        seenMat.add(m);
        for (const v of Object.values(m)) {
          if (v instanceof THREE.Texture && !seenTex.has(v)) {
            seenTex.add(v);
            v.dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

/**
 * Single cached loader strictly for the player tank GLB (avc_mk1.glb).
 * Loads once and is shared across all loadouts and all maps.
 * Fails softly to null so the procedural tank fallback always works.
 */
export class PlayerTankLoader {
  private loader = new GLTFLoader();
  private cachedPromise: Promise<GLTF | null> | null = null;
  private loadedGltf: GLTF | null = null;
  private generation = 0;

  load(): Promise<GLTF | null> {
    if (this.cachedPromise) return this.cachedPromise;
    const myGen = this.generation;
    this.cachedPromise = this.loader
      .loadAsync(PLAYER_TANK_PATH)
      .then((gltf) => {
        if (this.generation !== myGen) {
          disposeGltfResources(gltf.scene);
          return null;
        }
        this.loadedGltf = gltf;
        return gltf;
      })
      .catch(() => null);
    return this.cachedPromise;
  }

  dispose(): void {
    this.generation += 1;
    if (this.loadedGltf) {
      disposeGltfResources(this.loadedGltf.scene);
      this.loadedGltf = null;
    }
    this.cachedPromise = null;
  }
}
