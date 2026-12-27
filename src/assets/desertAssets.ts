import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GraphicsQuality } from '../ironjaw/types';

export type DesertAssetType = 'gltf' | 'texture' | 'exr';

export interface DesertAssetEntry {
  key: string;
  path: string;
  type: DesertAssetType;
  sizeBytes: number;
  colorSpace?: 'srgb' | 'linear';
}

/**
 * Complete manifest of Desert Outpost visual assets located in public/assets/.
 * Total size: 20,262,270 bytes (~19.32 MB), well under the 40 MB budget.
 */
export const DESERT_ASSET_MANIFEST: readonly DesertAssetEntry[] = [
  // Main tank (Quaternius)
  {
    key: 'tankMain',
    path: '/assets/tanks/quaternius_main.glb',
    type: 'gltf',
    sizeBytes: 836_728,
  },
  // Desert props
  {
    key: 'barrel',
    path: '/assets/desert/props/barrel.glb',
    type: 'gltf',
    sizeBytes: 691_964,
  },
  {
    key: 'roadBarrier',
    path: '/assets/desert/props/road_barrier.glb',
    type: 'gltf',
    sizeBytes: 3_749_748,
  },
  {
    key: 'utilityBox',
    path: '/assets/desert/props/utility_box.glb',
    type: 'gltf',
    sizeBytes: 2_028_236,
  },
  // Ground textures: rocky_trail
  {
    key: 'rockyTrailDiff',
    path: '/assets/desert/textures/rocky_trail/rocky_trail_diff.jpg',
    type: 'texture',
    sizeBytes: 1_081_951,
    colorSpace: 'srgb',
  },
  {
    key: 'rockyTrailNor',
    path: '/assets/desert/textures/rocky_trail/rocky_trail_nor_gl.jpg',
    type: 'texture',
    sizeBytes: 1_404_062,
    colorSpace: 'linear',
  },
  {
    key: 'rockyTrailArm',
    path: '/assets/desert/textures/rocky_trail/rocky_trail_arm.jpg',
    type: 'texture',
    sizeBytes: 1_091_755,
    colorSpace: 'linear',
  },
  // Ground textures: gravelly_sand
  {
    key: 'gravellySandDiff',
    path: '/assets/desert/textures/gravelly_sand/gravelly_sand_diff.jpg',
    type: 'texture',
    sizeBytes: 1_068_296,
    colorSpace: 'srgb',
  },
  {
    key: 'gravellySandNor',
    path: '/assets/desert/textures/gravelly_sand/gravelly_sand_nor_gl.jpg',
    type: 'texture',
    sizeBytes: 1_393_510,
    colorSpace: 'linear',
  },
  {
    key: 'gravellySandArm',
    path: '/assets/desert/textures/gravelly_sand/gravelly_sand_arm.jpg',
    type: 'texture',
    sizeBytes: 831_941,
    colorSpace: 'linear',
  },
  // Container metal textures: rusty_metal_grid
  {
    key: 'rustyMetalDiff',
    path: '/assets/desert/textures/rusty_metal/rusty_metal_grid_diff_1k.jpg',
    type: 'texture',
    sizeBytes: 195_211,
    colorSpace: 'srgb',
  },
  {
    key: 'rustyMetalArm',
    path: '/assets/desert/textures/rusty_metal/rusty_metal_grid_arm_1k.jpg',
    type: 'texture',
    sizeBytes: 145_974,
    colorSpace: 'linear',
  },
  {
    key: 'rustyMetalAo',
    path: '/assets/desert/textures/rusty_metal/rusty_metal_grid_ao_1k.jpg',
    type: 'texture',
    sizeBytes: 72_551,
    colorSpace: 'linear',
  },
  // HDRI environment lighting
  {
    key: 'envExr',
    path: '/assets/desert/hdri/aarfontein_broken_dam_1k.exr',
    type: 'exr',
    sizeBytes: 5_670_343,
  },
];

export const DESERT_MISSING_ASSETS: readonly string[] = [
  '/assets/desert/props/electricity_poles.glb',
];

export const DESERT_TOTAL_BYTES = DESERT_ASSET_MANIFEST.reduce(
  (sum, item) => sum + item.sizeBytes,
  0,
);

export interface DesertAssetBundle {
  tankMain: GLTF | null;
  barrel: GLTF | null;
  roadBarrier: GLTF | null;
  utilityBox: GLTF | null;
  rockyTrail: {
    diff: THREE.Texture;
    nor: THREE.Texture;
    arm: THREE.Texture;
  } | null;
  gravellySand: {
    diff: THREE.Texture;
    nor: THREE.Texture;
    arm: THREE.Texture;
  } | null;
  rustyMetal: {
    diff: THREE.Texture;
    arm: THREE.Texture;
    ao: THREE.Texture;
  } | null;
  envExr: THREE.DataTexture | null;
  failedPaths: string[];
}

function getAnisotropyForQuality(quality: GraphicsQuality, maxAniso: number): number {
  if (quality === 'low') return 1;
  if (quality === 'medium') return Math.max(1, Math.min(4, maxAniso));
  return Math.max(1, Math.min(8, maxAniso));
}

function disposeObjectResources(root: THREE.Object3D, disposedTex: Set<THREE.Texture>): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.SkinnedMesh || obj instanceof THREE.InstancedMesh) {
      if (obj.geometry && !seenGeo.has(obj.geometry)) {
        seenGeo.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || seenMat.has(m)) continue;
        seenMat.add(m);
        for (const value of Object.values(m)) {
          if (value instanceof THREE.Texture && !disposedTex.has(value)) {
            disposedTex.add(value);
            value.dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

/**
 * Single cached loader for all Desert Outpost assets.
 * Loads lazily only when Desert is active, deduplicates requests, reports progress,
 * fails softly per asset so procedural fallbacks always work, and disposes cleanly on exit.
 */
export class DesertAssetLoader {
  private gltfLoader = new GLTFLoader();
  private texLoader = new THREE.TextureLoader();
  private exrLoader = new EXRLoader();
  private gltfCache = new Map<string, Promise<GLTF | null>>();
  private texCache = new Map<string, Promise<THREE.Texture | null>>();
  private exrCache = new Map<string, Promise<THREE.DataTexture | null>>();
  private loadedGltfs = new Set<GLTF>();
  private loadedTextures = new Set<THREE.Texture>();
  private failedPaths = new Set<string>();
  private bundlePromise: Promise<DesertAssetBundle> | null = null;
  private generation = 0;

  loadAll(
    maxAniso: number,
    quality: GraphicsQuality,
    onProgress?: (progress: number, loaded: number, total: number) => void,
  ): Promise<DesertAssetBundle> {
    if (this.bundlePromise) return this.bundlePromise;

    const myGen = this.generation;
    const total = DESERT_ASSET_MANIFEST.length;
    let done = 0;
    const aniso = getAnisotropyForQuality(quality, maxAniso);

    const tick = () => {
      done += 1;
      onProgress?.(Math.min(1, done / total), done, total);
    };

    const loadEntry = (entry: DesertAssetEntry): Promise<unknown> => {
      if (entry.type === 'gltf') {
        return this.loadGltf(entry.path, myGen).finally(tick);
      }
      if (entry.type === 'exr') {
        return this.loadExr(entry.path, myGen).finally(tick);
      }
      return this.loadTexture(entry.path, entry.colorSpace === 'srgb', aniso, myGen).finally(tick);
    };

    this.bundlePromise = Promise.all(
      DESERT_ASSET_MANIFEST.map((entry) => loadEntry(entry).then((val) => [entry.key, val] as const)),
    ).then((pairs) => {
      const map = new Map<string, unknown>(pairs);
      const getTex = (k: string) => (map.get(k) as THREE.Texture | null) ?? null;

      const rtDiff = getTex('rockyTrailDiff');
      const rtNor = getTex('rockyTrailNor');
      const rtArm = getTex('rockyTrailArm');
      const gsDiff = getTex('gravellySandDiff');
      const gsNor = getTex('gravellySandNor');
      const gsArm = getTex('gravellySandArm');
      const rmDiff = getTex('rustyMetalDiff');
      const rmArm = getTex('rustyMetalArm');
      const rmAo = getTex('rustyMetalAo');

      return {
        tankMain: (map.get('tankMain') as GLTF | null) ?? null,
        barrel: (map.get('barrel') as GLTF | null) ?? null,
        roadBarrier: (map.get('roadBarrier') as GLTF | null) ?? null,
        utilityBox: (map.get('utilityBox') as GLTF | null) ?? null,
        rockyTrail: rtDiff && rtNor && rtArm ? { diff: rtDiff, nor: rtNor, arm: rtArm } : null,
        gravellySand: gsDiff && gsNor && gsArm ? { diff: gsDiff, nor: gsNor, arm: gsArm } : null,
        rustyMetal: rmDiff && rmArm && rmAo ? { diff: rmDiff, arm: rmArm, ao: rmAo } : null,
        envExr: (map.get('envExr') as THREE.DataTexture | null) ?? null,
        failedPaths: Array.from(this.failedPaths),
      };
    });

    return this.bundlePromise;
  }

  private loadGltf(path: string, myGen: number): Promise<GLTF | null> {
    const existing = this.gltfCache.get(path);
    if (existing) return existing;

    const p = this.gltfLoader
      .loadAsync(path)
      .then((gltf) => {
        if (this.generation !== myGen) {
          disposeObjectResources(gltf.scene, new Set());
          return null;
        }
        this.loadedGltfs.add(gltf);
        return gltf;
      })
      .catch(() => {
        if (this.generation === myGen) this.failedPaths.add(path);
        return null;
      });
    this.gltfCache.set(path, p);
    return p;
  }

  private loadTexture(path: string, isSrgb: boolean, aniso: number, myGen: number): Promise<THREE.Texture | null> {
    const existing = this.texCache.get(path);
    if (existing) return existing;

    const p = this.texLoader
      .loadAsync(path)
      .then((tex) => {
        if (this.generation !== myGen) {
          tex.dispose();
          return null;
        }
        tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = aniso;
        tex.needsUpdate = true;
        this.loadedTextures.add(tex);
        return tex;
      })
      .catch(() => {
        if (this.generation === myGen) this.failedPaths.add(path);
        return null;
      });
    this.texCache.set(path, p);
    return p;
  }

  private loadExr(path: string, myGen: number): Promise<THREE.DataTexture | null> {
    const existing = this.exrCache.get(path);
    if (existing) return existing;

    const p = this.exrLoader
      .loadAsync(path)
      .then((tex) => {
        if (this.generation !== myGen) {
          tex.dispose();
          return null;
        }
        tex.mapping = THREE.EquirectangularReflectionMapping;
        this.loadedTextures.add(tex);
        return tex;
      })
      .catch(() => {
        if (this.generation === myGen) this.failedPaths.add(path);
        return null;
      });
    this.exrCache.set(path, p);
    return p;
  }

  updateAnisotropy(maxAniso: number, quality: GraphicsQuality): void {
    const aniso = getAnisotropyForQuality(quality, maxAniso);
    for (const tex of this.loadedTextures) {
      if (!(tex instanceof THREE.DataTexture) && tex.anisotropy !== aniso) {
        tex.anisotropy = aniso;
        tex.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.generation += 1;
    const disposedTex = new Set<THREE.Texture>();
    for (const tex of this.loadedTextures) {
      if (!disposedTex.has(tex)) {
        disposedTex.add(tex);
        tex.dispose();
      }
    }
    this.loadedTextures.clear();

    for (const gltf of this.loadedGltfs) {
      disposeObjectResources(gltf.scene, disposedTex);
    }
    this.loadedGltfs.clear();

    this.gltfCache.clear();
    this.texCache.clear();
    this.exrCache.clear();
    this.failedPaths.clear();
    this.bundlePromise = null;
  }
}
