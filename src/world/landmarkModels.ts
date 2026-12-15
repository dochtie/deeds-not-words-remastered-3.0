import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { computeModelFit, type ModelFitSpec } from './modelNormalization';

/**
 * Full-PBR GLB loader for both sculpted heritage landmarks and Sketchfab 3D
 * assets (`public/assets/models/*.glb`).
 *
 * - Caches every parsed GLTF scene in memory so repeated props (lamps,
 *   postboxes, benches, fountains, vehicles) incur only one fetch and share
 *   GPU geometries & textures cleanly.
 * - Preserves full multi-mesh Sketchfab hierarchies and embedded PBR maps
 *   (`map`, `normalMap`, `roughnessMap`, `metalnessMap`, `emissiveMap`).
 * - Supports stripping display pedestals/backdrops (`stripPattern`),
 *   auto-fitting to exact world-metre dimensions (`computeModelFit`), flush
 *   grounding at `y`, optional shadow casting/receiving, and hiding a
 *   procedural fallback object once the 3D asset finishes streaming in.
 */

export type LandmarkModelName =
  | 'scott_monument'
  | 'bandstand_gazebo'
  | 'big_ben'
  | 'market_clocktower'
  | 'triumphal_arch'
  | 'victorian_fountain'
  | 'british_postbox'
  | 'victorian_lamp'
  | 'park_bench'
  | 'vintage_motorcar'
  | 'vintage_tram'
  | 'vintage_bicycle'
  | 'delivery_van'
  | 'printing_press';

export interface LandmarkMountOptions {
  /** World X, Z and ground Y of the model's bottom centre. */
  x: number;
  y?: number;
  z: number;
  /** Desired height in world metres (uniformly scaled). */
  height: number;
  /** Y rotation in radians. */
  rotY?: number;
  /** Optional colour tint multiplier (default white). */
  tint?: THREE.ColorRepresentation;
  /** Optional fallback procedural object hidden once the GLB mounts. */
  fallback?: THREE.Object3D;
}

export interface SketchfabMountOptions extends ModelFitSpec {
  /** World/local placement of the model's bottom centre. */
  x?: number;
  y?: number;
  z?: number;
  /** Rotation in radians around Y, X, Z applied before measuring bounding box. */
  rotY?: number;
  rotX?: number;
  rotZ?: number;
  /** Optional regex matching mesh or material names to exclude (e.g. baked backdrops/floors). */
  stripPattern?: RegExp;
  /** Optional colour tint multiplier applied to opaque non-glass surfaces. */
  tint?: THREE.ColorRepresentation;
  /** Optional envMapIntensity override (default 1.0). */
  envMapIntensity?: number;
  /** Minimum roughness clamp so overly shiny raw exports still read naturally outdoors. */
  minRoughness?: number;
  /** Maximum roughness clamp so muddy exports catch golden-hour light. */
  maxRoughness?: number;
  /** Whether meshes cast shadows (default true). */
  castShadow?: boolean;
  /** Whether meshes receive shadows (default true). */
  receiveShadow?: boolean;
  /** Force BLEND materials without real translucency (e.g. photogrammetry masonry) to solid alphaTest. */
  forceOpaque?: boolean;
  /** Optional procedural fallback group hidden cleanly once the Sketchfab model mounts. */
  fallback?: THREE.Object3D;
  /** Optional callback fired once the model is attached to `parent`. */
  onMounted?: (root: THREE.Group) => void;
}

const loader = new GLTFLoader();

// Support legacy glTF KHR_materials_pbrSpecularGlossiness exports (common on Sketchfab)
// by converting diffuseFactor / diffuseTexture / glossinessFactor to PBR MeshStandardMaterial.
loader.register((parser) => ({
  name: 'KHR_materials_pbrSpecularGlossiness',
  getMaterialType(materialIndex: number) {
    const matDef = parser.json.materials?.[materialIndex];
    if (!matDef?.extensions?.KHR_materials_pbrSpecularGlossiness) return null;
    return THREE.MeshStandardMaterial;
  },
  extendMaterialParams(materialIndex: number, materialParams: Record<string, unknown>) {
    const matDef = parser.json.materials?.[materialIndex];
    const ext = matDef?.extensions?.KHR_materials_pbrSpecularGlossiness as
      | {
          diffuseFactor?: number[];
          diffuseTexture?: { index: number; texCoord?: number };
          glossinessFactor?: number;
          specularFactor?: number[];
        }
      | undefined;
    if (!ext) return Promise.resolve();

    const pending: Promise<unknown>[] = [];
    if (Array.isArray(ext.diffuseFactor)) {
      const [r = 1, g = 1, b = 1, a = 1] = ext.diffuseFactor;
      materialParams.color = new THREE.Color(r, g, b);
      if (a < 0.99) {
        materialParams.opacity = a;
        materialParams.transparent = true;
      }
    }

    const gloss = typeof ext.glossinessFactor === 'number' ? ext.glossinessFactor : 0.45;
    const spec = Array.isArray(ext.specularFactor)
      ? Math.max(ext.specularFactor[0] ?? 0, ext.specularFactor[1] ?? 0, ext.specularFactor[2] ?? 0)
      : 0.25;
    materialParams.roughness = Math.max(0.18, Math.min(0.92, 1.0 - gloss * 0.65));
    materialParams.metalness = spec > 0.6 ? Math.min(0.65, (spec - 0.45) * 1.0) : 0.08;

    const matName = String(matDef.name ?? '');
    if (/flame|emiss/i.test(matName)) {
      materialParams.emissive = new THREE.Color(0xffc966);
      materialParams.emissiveIntensity = 1.65;
      materialParams.roughness = 0.2;
      materialParams.metalness = 0.0;
    } else if (/glass/i.test(matName)) {
      materialParams.color = new THREE.Color(0xfff4d6);
      materialParams.opacity = 0.42;
      materialParams.transparent = true;
      materialParams.roughness = 0.14;
      materialParams.metalness = 0.12;
      materialParams.depthWrite = false;
    }

    if (ext.diffuseTexture) {
      pending.push(
        parser.assignTexture(materialParams, 'map', ext.diffuseTexture, THREE.SRGBColorSpace),
      );
    }
    return Promise.all(pending);
  },
}));

const sceneCache = new Map<LandmarkModelName, Promise<THREE.Group | null>>();
const flatCache = new Map<string, THREE.Group>();

function loadGltfScene(name: LandmarkModelName): Promise<THREE.Group | null> {
  const cached = sceneCache.get(name);
  if (cached) return cached;

  const url = `${import.meta.env.BASE_URL}assets/models/${name}.glb`;
  const promise = new Promise<THREE.Group | null>((resolve) => {
    loader.load(
      url,
      (gltf) => {
        // Ensure all embedded textures use crisp filtering & proper color spaces
        gltf.scene.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat) continue;
            const std = mat as THREE.MeshStandardMaterial;
            if (std.map) {
              std.map.colorSpace = THREE.SRGBColorSpace;
              std.map.anisotropy = 4;
            }
            if (std.emissiveMap) {
              std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
            }
            if (std.normalMap) {
              std.normalMap.anisotropy = 4;
            }
          }
        });
        resolve(gltf.scene);
      },
      undefined,
      () => resolve(null),
    );
  });

  sceneCache.set(name, promise);
  return promise;
}


const MAP_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'lightMap',
] as const;
const KEEP_ATTRS = ['position', 'normal', 'uv', 'uv1', 'color'];

/** True for a solid, untextured PBR material whose colour can be baked into vertex colours. */
function isPlainMaterial(mat: THREE.Material): mat is THREE.MeshStandardMaterial {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false;
  if (mat.transparent || mat.alphaTest > 0 || mat.vertexColors) return false;
  const rec = mat as unknown as Record<string, unknown>;
  if (MAP_KEYS.some((k) => rec[k])) return false;
  return mat.emissive.r + mat.emissive.g + mat.emissive.b < 0.01;
}

/**
 * Plain Float32 copy of an attribute. Quantized glTF files store positions, normals & UVs as
 * (normalized) 8/16-bit integers, which cannot hold baked world transforms.
 */
function toFloatAttribute(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferAttribute {
  const size = attr.itemSize;
  const out = new Float32Array(attr.count * size);
  for (let i = 0; i < attr.count; i += 1) {
    for (let c = 0; c < size; c += 1) out[i * size + c] = attr.getComponent(i, c);
  }
  return new THREE.BufferAttribute(out, size);
}

/** World-space, indexed copy of a mesh's geometry with only the attributes we render. */
function bakeGeometry(mesh: THREE.Mesh, keep: readonly string[]): THREE.BufferGeometry {
  const src = mesh.geometry;
  const geo = new THREE.BufferGeometry();
  for (const name of keep) {
    const attr = src.getAttribute(name);
    if (attr) geo.setAttribute(name, toFloatAttribute(attr));
  }
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const count = geo.getAttribute('position').count;
  let index: number[] | null = null;
  if (src.index) {
    index = Array.from(src.index.array as ArrayLike<number>);
  } else {
    index = Array.from({ length: count }, (_, i) => i);
  }
  // Mirrored nodes flip the triangle winding: swap back so faces are not culled inside-out.
  if (mesh.matrixWorld.determinant() < 0) {
    for (let i = 0; i + 2 < index.length; i += 3) {
      const t = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = t;
    }
  }
  geo.setIndex(index);
  geo.applyMatrix4(mesh.matrixWorld);
  return geo;
}

/** Attribute names present on every geometry in the list (position always kept). */
function sharedAttributes(meshes: THREE.Mesh[]): string[] {
  return KEEP_ATTRS.filter(
    (name) => name === 'position' || name === 'normal' || meshes.every((m) => m.geometry.getAttribute(name)),
  );
}

/**
 * Collapses a multi-mesh GLB hierarchy into as few meshes as possible: one per textured /
 * special material, plus solid untextured parts merged together with their colours baked
 * into vertex colours. Sketchfab exports often arrive as 30-80 separate meshes (the motorcar
 * and tram), which would otherwise cost one draw call each, for every copy in the street.
 */
export function flattenModel(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const byMaterial = new Map<THREE.Material, THREE.Mesh[]>();
  const plainBuckets = new Map<string, { mats: THREE.MeshStandardMaterial[]; meshes: THREE.Mesh[] }>();
  const out = new THREE.Group();
  out.name = root.name;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
    const geo = obj.geometry as THREE.BufferGeometry;
    if (
      !geo?.getAttribute('position') ||
      Array.isArray(obj.material) ||
      Object.keys(geo.morphAttributes).length > 0 ||
      (obj as THREE.SkinnedMesh).isSkinnedMesh
    ) {
      // Unusual meshes are kept as they are (world transform baked into the node).
      const copy = obj.clone();
      obj.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
      out.add(copy);
      return;
    }
    const mat = obj.material;
    if (isPlainMaterial(mat)) {
      const key = `${mat.side}|${Math.round(mat.roughness * 4)}|${Math.round(mat.metalness * 2)}|${mat.flatShading}`;
      const bucket = plainBuckets.get(key) ?? { mats: [], meshes: [] };
      bucket.mats.push(mat);
      bucket.meshes.push(obj);
      plainBuckets.set(key, bucket);
    } else {
      const list = byMaterial.get(mat) ?? [];
      list.push(obj);
      byMaterial.set(mat, list);
    }
  });

  for (const [mat, meshes] of byMaterial) {
    const keep = sharedAttributes(meshes);
    const merged = mergeGeometries(meshes.map((m) => bakeGeometry(m, keep)));
    if (!merged) {
      for (const m of meshes) {
        const copy = m.clone();
        m.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
        out.add(copy);
      }
      continue;
    }
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = meshes[0].name;
    out.add(mesh);
  }

  for (const { mats, meshes } of plainBuckets.values()) {
    const geos = meshes.map((m, i) => {
      const g = bakeGeometry(m, ['position', 'normal']);
      const c = mats[i].color;
      const n = g.getAttribute('position').count;
      const colors = new Float32Array(n * 3);
      for (let v = 0; v < n; v += 1) {
        colors[v * 3] = c.r;
        colors[v * 3 + 1] = c.g;
        colors[v * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      return g;
    });
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    const first = mats[0];
    const avg = (f: (m: THREE.MeshStandardMaterial) => number): number =>
      mats.reduce((sum, m) => sum + f(m), 0) / mats.length;
    const mat = new THREE.MeshStandardMaterial({
      name: first.name,
      color: 0xffffff,
      vertexColors: true,
      roughness: avg((m) => m.roughness),
      metalness: avg((m) => m.metalness),
      side: first.side,
      flatShading: first.flatShading,
    });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = meshes[0].name;
    out.add(mesh);
  }
  return out;
}

/**
 * Upgrades and clones a material for an instance so tinting / PBR tuning
 * never mutates the shared cached prototype.
 */
function upgradeMaterial(
  src: THREE.Material,
  opts: SketchfabMountOptions,
): THREE.Material {
  const mat = src.clone();
  const tintColor = opts.tint !== undefined ? new THREE.Color(opts.tint) : null;
  const envInt = opts.envMapIntensity ?? 0.95;

  if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
    if (opts.forceOpaque && !/glass/i.test(mat.name)) {
      mat.transparent = false;
      mat.opacity = 1;
      mat.alphaTest = 0.35;
      mat.depthWrite = true;
    }
    if (tintColor && !mat.transparent) {
      mat.color.multiply(tintColor);
    }
    if (opts.minRoughness !== undefined) {
      mat.roughness = Math.max(opts.minRoughness, mat.roughness);
    }
    if (opts.maxRoughness !== undefined && !mat.roughnessMap) {
      mat.roughness = Math.min(opts.maxRoughness, mat.roughness);
    }
    mat.envMapIntensity = envInt;
    mat.needsUpdate = true;
    return mat;
  }

  // Upgrade any non-PBR basic/lambert/phong material inside an older export to MeshStandardMaterial
  const legacy = mat as THREE.MeshLambertMaterial;
  const std = new THREE.MeshStandardMaterial({
    color: legacy.color ? legacy.color.clone() : new THREE.Color(0xffffff),
    map: legacy.map ?? null,
    transparent: legacy.transparent,
    opacity: legacy.opacity,
    side: legacy.side,
    roughness: opts.minRoughness ?? 0.78,
    metalness: 0.06,
    envMapIntensity: envInt,
  });
  if (tintColor && !std.transparent) {
    std.color.multiply(tintColor);
  }
  return std;
}

/**
 * Loads, strips, normalizes, and mounts a multi-mesh PBR Sketchfab GLB model
 * onto `parent`. Safe to call dozens of times for repeated street props or
 * vehicles — each GLB is fetched and decoded only once.
 */
export function mountSketchfabModel(
  parent: THREE.Object3D,
  name: LandmarkModelName,
  opts: SketchfabMountOptions,
): THREE.Group {
  const anchor = new THREE.Group();
  anchor.name = `sketchfab-${name}`;
  anchor.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  parent.add(anchor);

  void loadGltfScene(name).then((proto) => {
    if (!proto) return;

    const clone = proto.clone(true);

    // Strip unwanted studio backdrops / pedestal planes if requested
    if (opts.stripPattern) {
      const toRemove: THREE.Object3D[] = [];
      clone.traverse((obj) => {
        if (opts.stripPattern!.test(obj.name)) {
          toRemove.push(obj);
          return;
        }
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          if (mats.some((m) => m && opts.stripPattern!.test(m.name))) {
            toRemove.push(obj);
          }
        }
      });
      for (const rem of toRemove) {
        rem.parent?.remove(rem);
      }
    }

    // Merge the remaining meshes so each copy costs a handful of draw calls, not dozens
    const flatKey = `${name}|${opts.stripPattern?.source ?? ''}`;
    let flat = flatCache.get(flatKey);
    if (!flat) {
      flat = flattenModel(clone);
      flatCache.set(flatKey, flat);
    }
    const model = flat.clone(true);

    // Apply requested orientation before measuring bounding box
    const orientGroup = new THREE.Group();
    if (opts.rotX) orientGroup.rotation.x = opts.rotX;
    if (opts.rotY) orientGroup.rotation.y = opts.rotY;
    if (opts.rotZ) orientGroup.rotation.z = opts.rotZ;
    orientGroup.add(model);
    orientGroup.updateMatrixWorld(true);

    // Measure tight world-space bounding box of remaining meshes
    const box = new THREE.Box3().setFromObject(orientGroup);
    if (box.isEmpty()) return;

    const fit = computeModelFit(box.min, box.max, opts);
    orientGroup.scale.setScalar(fit.scale);
    orientGroup.position.set(fit.offset.x, fit.offset.y, fit.offset.z);

    const castShadow = opts.castShadow ?? true;
    const receiveShadow = opts.receiveShadow ?? true;

    model.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => upgradeMaterial(m, opts));
      } else if (obj.material) {
        obj.material = upgradeMaterial(obj.material, opts);
      }
    });

    anchor.add(orientGroup);

    if (opts.fallback) {
      opts.fallback.visible = false;
    }
    opts.onMounted?.(anchor);
  });

  return anchor;
}


const distanceCulled: { obj: THREE.Object3D; x: number; z: number; dist2: number }[] = [];

/** Hides far-away clusters of instanced street props (call once per frame with the camera). */
export function updateInstancedPropCulling(cameraPos: THREE.Vector3): void {
  for (const c of distanceCulled) {
    const dx = c.x - cameraPos.x;
    const dz = c.z - cameraPos.z;
    c.obj.visible = dx * dx + dz * dz < c.dist2;
  }
}

/**
 * Mounts many copies of one static model (street lamps, benches, postboxes, fountains) as
 * InstancedMeshes, so all copies together cost one draw call per merged part instead of
 * one per part per copy. Each placement may have its own position, rotation and size.
 */
export function mountInstancedSketchfabModels(
  parent: THREE.Object3D,
  name: LandmarkModelName,
  placements: readonly SketchfabMountOptions[],
  shared: SketchfabMountOptions,
  /** Optional: hide each cluster of copies when the camera is further than this (metres). */
  hideBeyond?: number,
): THREE.Group {
  const holder = new THREE.Group();
  holder.name = `sketchfab-${name}-instanced`;
  parent.add(holder);
  if (placements.length === 0) return holder;

  // Copies within ~60 m of each other share one cluster, so a whole cluster can be culled
  const CLUSTER = 60;
  const clusters = new Map<string, SketchfabMountOptions[]>();
  for (const pl of placements) {
    const key = `${Math.floor((pl.x ?? 0) / CLUSTER)},${Math.floor((pl.z ?? 0) / CLUSTER)}`;
    const list = clusters.get(key) ?? [];
    list.push(pl);
    clusters.set(key, list);
  }
  if (hideBeyond !== undefined && clusters.size > 1) {
    for (const list of clusters.values()) {
      const sub = mountInstancedSketchfabModels(holder, name, list, shared, hideBeyond);
      sub.name = `${holder.name}-cluster`;
    }
    return holder;
  }
  if (hideBeyond !== undefined) {
    const cx = placements.reduce((sum, p) => sum + (p.x ?? 0), 0) / placements.length;
    const cz = placements.reduce((sum, p) => sum + (p.z ?? 0), 0) / placements.length;
    distanceCulled.push({ obj: holder, x: cx, z: cz, dist2: hideBeyond * hideBeyond });
  }

  void loadGltfScene(name).then((proto) => {
    if (!proto) return;
    const flatKey = `${name}|`;
    let flat = flatCache.get(flatKey);
    if (!flat) {
      flat = flattenModel(proto.clone(true));
      flatCache.set(flatKey, flat);
    }
    const parts: THREE.Mesh[] = [];
    flat.traverse((o) => {
      if (o instanceof THREE.Mesh) parts.push(o);
    });
    if (parts.length === 0) return;

    // One matrix per (placement, part), measured exactly as mountSketchfabModel would place it
    const matrices: THREE.Matrix4[][] = parts.map(() => []);
    for (const place of placements) {
      const opts = { ...shared, ...place };
      const model = flat!.clone(true);
      const orientGroup = new THREE.Group();
      if (opts.rotX) orientGroup.rotation.x = opts.rotX;
      if (opts.rotY) orientGroup.rotation.y = opts.rotY;
      if (opts.rotZ) orientGroup.rotation.z = opts.rotZ;
      orientGroup.add(model);
      orientGroup.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(orientGroup);
      if (box.isEmpty()) return;
      const fit = computeModelFit(box.min, box.max, opts);
      orientGroup.scale.setScalar(fit.scale);
      orientGroup.position.set(fit.offset.x, fit.offset.y, fit.offset.z);
      const anchor = new THREE.Group();
      anchor.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
      anchor.add(orientGroup);
      anchor.updateMatrixWorld(true);
      const copies: THREE.Mesh[] = [];
      model.traverse((o) => {
        if (o instanceof THREE.Mesh) copies.push(o);
      });
      copies.forEach((m, i) => matrices[i]?.push(m.matrixWorld.clone()));
    }

    parts.forEach((part, i) => {
      const mat = Array.isArray(part.material)
        ? part.material.map((m) => upgradeMaterial(m, shared))
        : upgradeMaterial(part.material, shared);
      const inst = new THREE.InstancedMesh(part.geometry, mat, matrices[i].length);
      inst.name = `sketchfab-${name}`;
      matrices[i].forEach((m, j) => inst.setMatrixAt(j, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.castShadow = shared.castShadow ?? true;
      inst.receiveShadow = shared.receiveShadow ?? true;
      holder.add(inst);
    });
    shared.onMounted?.(holder);
  });

  return holder;
}

/**
 * Backwards-compatible landmark mount helper (now powered by full PBR
 * `MeshStandardMaterial`, shadows, and IBL reflections).
 */
export function mountLandmarkModel(
  parent: THREE.Object3D,
  name: LandmarkModelName,
  opts: LandmarkMountOptions,
): THREE.Group {
  return mountSketchfabModel(parent, name, {
    x: opts.x,
    y: opts.y ?? 0,
    z: opts.z,
    targetHeight: opts.height,
    rotY: opts.rotY ?? 0,
    tint: opts.tint,
    minRoughness: 0.55,
    maxRoughness: 0.9,
    envMapIntensity: 0.9,
    castShadow: true,
    receiveShadow: true,
    fallback: opts.fallback,
  });
}

/** Preloads outdoor Sketchfab & landmark GLB models during the title screen. */
export function preloadCityModels(): void {
  const outdoor: LandmarkModelName[] = [
    'scott_monument',
    'bandstand_gazebo',
    'big_ben',
    'market_clocktower',
    'triumphal_arch',
    'victorian_fountain',
    'british_postbox',
    'victorian_lamp',
    'park_bench',
    'vintage_motorcar',
    'vintage_tram',
    'vintage_bicycle',
    'delivery_van',
  ];
  outdoor.forEach((n) => {
    void loadGltfScene(n);
  });
}

export interface SculptedLandmarkSpec {
  file: LandmarkModelName;
  x: number;
  y: number;
  z: number;
  scale?: number;
  rotY?: number;
  brightness?: number;
}

/**
 * Legacy-compatible sculpted landmark batch loader (used for Scott Monument and
 * Princes Gardens Bandstand), now upgraded to full PBR `MeshStandardMaterial`
 * with shadow casting and IBL environment reflections.
 */
export function loadSculptedLandmarks(
  specs: readonly SculptedLandmarkSpec[],
  _baseUrl?: string,
): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'sculpted_landmarks';

  const defaultHeights: Partial<Record<LandmarkModelName, number>> = {
    scott_monument: 34,
    bandstand_gazebo: 7.4,
  };

  for (const s of specs) {
    const baseH = defaultHeights[s.file] ?? 12;
    const targetHeight = baseH * (s.scale ?? 1);
    const bright = s.brightness ?? 1;
    const tint = bright !== 1 ? new THREE.Color(bright, bright, bright) : undefined;
    mountSketchfabModel(group, s.file, {
      x: s.x,
      y: s.y,
      z: s.z,
      targetHeight,
      rotY: s.rotY ?? 0,
      tint,
      minRoughness: 0.52,
      maxRoughness: 0.88,
      envMapIntensity: 0.95,
      castShadow: true,
      receiveShadow: true,
    });
  }

  return {
    group,
    dispose() {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
    },
  };
}
