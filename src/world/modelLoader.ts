import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { ensureOutlineNormals, updateInstancedOutlineGeometry } from './outline';

/**
 * Cached Draco-enabled GLB loader for Remastered 3.0 sculpted 3D assets.
 *
 * All decoders are vendored under `./draco/` so the game remains 100% offline-ready
 * with zero external CDN requests on GitHub Pages and school Chromebooks.
 */

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('./draco/');
dracoLoader.preload();

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

export interface LoadedAsset {
  scene: THREE.Group;
  primaryMesh: THREE.Mesh | null;
  geometry: THREE.BufferGeometry | null;
  material: THREE.Material | THREE.Material[] | null;
}

const assetCache = new Map<string, Promise<LoadedAsset | null>>();

function prepareMesh(mesh: THREE.Mesh): void {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (mesh.geometry) {
    ensureOutlineNormals(mesh.geometry);
  }
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const mat of mats) {
    if (mat instanceof THREE.MeshStandardMaterial) {
      // Balance Hunyuan3D-2 painted textures so golden-hour lighting reads richly without dark shadows
      mat.roughness = 0.8;
      mat.metalness = 0.08;
      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.anisotropy = 4;
        mat.emissiveMap = mat.map;
        mat.emissive = new THREE.Color(0xfff4e0);
        mat.emissiveIntensity = 0.24;
      }
      mat.needsUpdate = true;
    }
  }
}

/**
 * Loads a Draco-compressed `.glb` from `./assets/models/<name>.glb`.
 * Resolves to `null` (never throws) if the asset has not been generated yet,
 * allowing procedural geometry fallbacks to render cleanly.
 */
export function loadSculptedModel(name: string): Promise<LoadedAsset | null> {
  const existing = assetCache.get(name);
  if (existing) return existing;

  const url = `./assets/models/${name}.glb`;
  const promise = new Promise<LoadedAsset | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => {
        let primaryMesh: THREE.Mesh | null = null;
        gltf.scene.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            prepareMesh(child);
            if (!primaryMesh) {
              primaryMesh = child;
            }
          }
        });
        resolve({
          scene: gltf.scene,
          primaryMesh,
          geometry: primaryMesh ? (primaryMesh as THREE.Mesh).geometry : null,
          material: primaryMesh ? (primaryMesh as THREE.Mesh).material : null,
        });
      },
      undefined,
      () => {
        // Missing model falls back gracefully to procedural mesh
        resolve(null);
      }
    );
  });

  assetCache.set(name, promise);
  return promise;
}

/**
 * Upgrades an existing InstancedMesh in-place to a sculpted Draco GLB once loaded,
 * syncing its comic-ink outline hull and keeping per-instance tinting working cleanly.
 */
export function upgradeInstancedMeshWithModel(
  inst: THREE.InstancedMesh,
  modelName: string,
  options?: {
    preserveInstanceColor?: boolean;
    onApplied?: (asset: LoadedAsset) => void;
    isDisposed?: () => boolean;
  },
): void {
  void loadSculptedModel(modelName).then((asset) => {
    if (!asset || !asset.geometry || !asset.material) return;
    if (options?.isDisposed?.()) return;

    const baseMat = Array.isArray(asset.material) ? asset.material[0] : asset.material;
    const mat = baseMat.clone();
    if (mat instanceof THREE.MeshStandardMaterial) {
      // Ensure white base color so instanceColor tinting multiplies cleanly without darkening
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
    }

    inst.geometry = asset.geometry;
    inst.material = mat;
    if (options?.preserveInstanceColor && inst.instanceColor) {
      inst.instanceColor.needsUpdate = true;
    }
    updateInstancedOutlineGeometry(inst, asset.geometry);
    options?.onApplied?.(asset);
  });
}
