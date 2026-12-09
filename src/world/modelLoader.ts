import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { ensureOutlineNormals } from './outline';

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
      // Slightly soften dielectric sheen so hand-painted Edwardian textures pop under golden-hour sun
      mat.roughness = Math.max(mat.roughness, 0.72);
      mat.metalness = Math.min(mat.metalness, 0.25);
      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.anisotropy = 4;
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
