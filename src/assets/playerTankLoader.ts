import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getApprovedVehicles, getVehicleEntry, type VehicleModelId } from './vehicleCatalogue';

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
 * Single cached loader for all approved vehicle GLBs (~6.0 MB total).
 * Fails softly per model so procedural fallbacks always remain available.
 */
export class PlayerTankLoader {
  private loader = new GLTFLoader();
  private promises = new Map<VehicleModelId, Promise<GLTF | null>>();
  private loaded = new Map<VehicleModelId, GLTF>();
  private generation = 0;

  load(): Promise<GLTF | null> {
    return this.loadById('avc_mk1');
  }

  loadById(id: VehicleModelId): Promise<GLTF | null> {
    const existing = this.promises.get(id);
    if (existing) return existing;

    const entry = getVehicleEntry(id);
    if (!entry) return Promise.resolve(null);

    const myGen = this.generation;
    const p = this.loader
      .loadAsync(entry.path)
      .then((gltf) => {
        if (this.generation !== myGen) {
          disposeGltfResources(gltf.scene);
          return null;
        }
        this.loaded.set(id, gltf);
        return gltf;
      })
      .catch((err) => {
        console.warn(`[TankLoader] Failed to load ${entry.path}:`, err);
        return null;
      });
    this.promises.set(id, p);
    return p;
  }

  loadAllApproved(onModelLoaded?: (id: VehicleModelId, gltf: GLTF) => void): Promise<Map<VehicleModelId, GLTF>> {
    const approved = getApprovedVehicles();
    return Promise.all(
      approved.map(async (entry) => {
        const gltf = await this.loadById(entry.id);
        if (gltf) onModelLoaded?.(entry.id, gltf);
        return [entry.id, gltf] as const;
      }),
    ).then((pairs) => {
      const out = new Map<VehicleModelId, GLTF>();
      for (const [id, gltf] of pairs) {
        if (gltf) out.set(id, gltf);
      }
      return out;
    });
  }

  getLoaded(id: VehicleModelId): GLTF | null {
    return this.loaded.get(id) ?? null;
  }

  dispose(): void {
    this.generation += 1;
    for (const gltf of this.loaded.values()) {
      disposeGltfResources(gltf.scene);
    }
    this.loaded.clear();
    this.promises.clear();
  }
}
