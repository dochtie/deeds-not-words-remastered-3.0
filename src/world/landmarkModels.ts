import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Sculpted landmark models (public/assets/models/*.glb).
 *
 * Each model is one mesh with one painted texture, so each costs one draw call. The files
 * are plain quantized glTF (KHR_mesh_quantization), which three.js reads without a Draco
 * decoder, so there is no extra worker or WASM to download on school Chromebooks.
 *
 * Models load in the background after the city is built. If a file is missing or fails to
 * load, the landmark is simply left out; nothing in gameplay depends on it.
 */

export interface SculptedLandmarkSpec {
  /** File name in public/assets/models, without .glb. */
  readonly file: string;
  /** Where the middle of the model's base goes. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Uniform scale applied to the model (its files are in real-world metres). */
  readonly scale: number;
  /** Turn about the vertical axis, in radians. */
  readonly rotY: number;
  /** Multiplies the painted texture (1 = as painted); lifts very dark models. */
  readonly brightness?: number;
}

export interface SculptedLandmarks {
  readonly group: THREE.Group;
  /** Resolves once every model has loaded or failed. */
  readonly ready: Promise<void>;
  dispose(): void;
}

export function loadSculptedLandmarks(
  specs: readonly SculptedLandmarkSpec[],
  modelBase = './assets/models/',
): SculptedLandmarks {
  const group = new THREE.Group();
  group.name = 'sculpted_landmarks';
  const owned: { geometry: THREE.BufferGeometry; material: THREE.Material; texture: THREE.Texture | null }[] = [];
  let disposed = false;
  const loader = new GLTFLoader();

  const ready = Promise.all(
    specs.map((spec) =>
      loader
        .loadAsync(modelBase + spec.file + '.glb')
        .then((gltf) => {
          let source: THREE.Mesh | null = null;
          gltf.scene.traverse((o) => {
            if (!source && (o as THREE.Mesh).isMesh) source = o as THREE.Mesh;
          });
          if (!source) return;
          const src = source as THREE.Mesh;
          // Quantized files keep their positions as normalized integers and put the real
          // size in the node's transform, so keep that transform rather than baking it in
          // (baking would clamp every position to the -1..1 range).
          src.updateWorldMatrix(true, false);
          const fileMatrix = src.matrixWorld.clone();
          const geometry = src.geometry;
          const srcMat = (Array.isArray(src.material) ? src.material[0] : src.material) as THREE.MeshStandardMaterial;
          const texture = srcMat.map ?? null;
          if (texture) {
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = 4;
          }
          // Lambert, like the rest of the city: cheaper than the file's PBR material
          const material = new THREE.MeshLambertMaterial({ map: texture });
          material.color.setScalar(spec.brightness ?? 1);
          srcMat.dispose();
          if (disposed) {
            geometry.dispose();
            material.dispose();
            texture?.dispose();
            return;
          }

          // Stand the model's base on (x, y, z), centred on its footprint
          geometry.computeBoundingBox();
          const box = (geometry.boundingBox as THREE.Box3).clone().applyMatrix4(fileMatrix);
          const recentre = new THREE.Matrix4().makeTranslation(
            -(box.min.x + box.max.x) / 2,
            -box.min.y,
            -(box.min.z + box.max.z) / 2,
          );
          const place = new THREE.Matrix4().compose(
            new THREE.Vector3(spec.x, spec.y, spec.z),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spec.rotY),
            new THREE.Vector3(spec.scale, spec.scale, spec.scale),
          );

          const mesh = new THREE.Mesh(geometry, material);
          mesh.name = 'landmark_' + spec.file;
          mesh.matrixAutoUpdate = false;
          mesh.matrix.copy(place).multiply(recentre).multiply(fileMatrix);
          group.add(mesh);
          owned.push({ geometry, material, texture });
        })
        .catch((err: unknown) => {
          console.warn(`Landmark model ${spec.file} did not load; leaving it out.`, err);
        }),
    ),
  ).then(() => undefined);

  return {
    group,
    ready,
    dispose() {
      disposed = true;
      for (const o of owned) {
        o.geometry.dispose();
        o.material.dispose();
        o.texture?.dispose();
      }
      owned.length = 0;
      group.clear();
    },
  };
}
