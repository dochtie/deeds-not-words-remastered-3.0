import * as THREE from 'three';

/**
 * Hand-painted Edwardian surface textures (`public/assets/textures/<name>.webp`)
 * enhanced with runtime-derived PBR tangent-space normal maps and calibrated
 * roughness maps (3x3 Sobel relief from luminance) plus anisotropic filtering.
 */

export interface PaintedSpec {
  readonly file: string;
  /** Physical width & height of one tile in world metres [w, h]. */
  readonly tileM: readonly [number, number];
  /** Base PBR roughness (0 = mirror, 1 = chalk matte). */
  readonly roughness: number;
  /** Base PBR metalness (0 = dielectric, 1 = bare metal). */
  readonly metalness: number;
  /** Strength of procedural normal-map micro-relief derived from albedo height. */
  readonly normalStrength: number;
  /** Roughness variation range around base roughness driven by surface grooves. */
  readonly roughnessSpread: number;
}

export const PAINTED_SPECS = {
  sandstone_ground:  { file: 'sandstone_ground.webp',  tileM: [4.5, 4.2], roughness: 0.86, metalness: 0.02, normalStrength: 2.2, roughnessSpread: 0.14 },
  sandstone_upper:   { file: 'sandstone_upper.webp',   tileM: [4.5, 3.6], roughness: 0.84, metalness: 0.02, normalStrength: 2.0, roughnessSpread: 0.12 },
  sandstone_upper_b: { file: 'sandstone_upper_b.webp', tileM: [4.5, 3.6], roughness: 0.85, metalness: 0.02, normalStrength: 2.1, roughnessSpread: 0.12 },
  brick_ground:      { file: 'brick_ground.webp',      tileM: [4.5, 4.0], roughness: 0.88, metalness: 0.02, normalStrength: 2.6, roughnessSpread: 0.14 },
  brick_upper:       { file: 'brick_upper.webp',       tileM: [4.5, 3.5], roughness: 0.86, metalness: 0.02, normalStrength: 2.4, roughnessSpread: 0.14 },
  shopfront_green:   { file: 'shopfront_green.webp',   tileM: [4.8, 4.4], roughness: 0.46, metalness: 0.08, normalStrength: 1.6, roughnessSpread: 0.26 },
  shopfront_navy:    { file: 'shopfront_navy.webp',    tileM: [4.8, 4.4], roughness: 0.45, metalness: 0.08, normalStrength: 1.6, roughnessSpread: 0.26 },
  shopfront_maroon:  { file: 'shopfront_maroon.webp',  tileM: [4.8, 4.4], roughness: 0.45, metalness: 0.08, normalStrength: 1.6, roughnessSpread: 0.26 },
  ashlar_plain:      { file: 'ashlar_plain.webp',      tileM: [5.0, 5.0], roughness: 0.84, metalness: 0.02, normalStrength: 2.2, roughnessSpread: 0.12 },
  landmark_ashlar:   { file: 'landmark_ashlar.webp',   tileM: [5.2, 4.6], roughness: 0.80, metalness: 0.04, normalStrength: 2.4, roughnessSpread: 0.14 },
  brick_plain:       { file: 'brick_plain.webp',       tileM: [4.5, 4.5], roughness: 0.88, metalness: 0.02, normalStrength: 2.7, roughnessSpread: 0.12 },
  slate_roof:        { file: 'slate_roof.webp',        tileM: [5.0, 5.0], roughness: 0.56, metalness: 0.12, normalStrength: 2.5, roughnessSpread: 0.18 },
  copper_roof:       { file: 'copper_roof.webp',       tileM: [5.0, 5.0], roughness: 0.36, metalness: 0.54, normalStrength: 1.8, roughnessSpread: 0.22 },
  red_tile_roof:     { file: 'red_tile_roof.webp',     tileM: [4.5, 4.5], roughness: 0.72, metalness: 0.04, normalStrength: 2.6, roughnessSpread: 0.16 },
  cobbles:           { file: 'cobbles.webp',           tileM: [5.5, 5.5], roughness: 0.66, metalness: 0.06, normalStrength: 3.4, roughnessSpread: 0.26 },
  flagstones:        { file: 'flagstones.webp',        tileM: [5.5, 5.5], roughness: 0.78, metalness: 0.03, normalStrength: 2.4, roughnessSpread: 0.18 },
  grass:             { file: 'grass.webp',             tileM: [8.0, 8.0], roughness: 0.92, metalness: 0.00, normalStrength: 1.8, roughnessSpread: 0.10 },
  gravel_path:       { file: 'gravel_path.webp',       tileM: [5.5, 5.5], roughness: 0.90, metalness: 0.00, normalStrength: 2.8, roughnessSpread: 0.12 },
  wood_planks:       { file: 'wood_planks.webp',       tileM: [3.5, 3.5], roughness: 0.66, metalness: 0.04, normalStrength: 2.4, roughnessSpread: 0.18 },
  awning_wspu:       { file: 'awning_wspu.webp',       tileM: [2.4, 2.4], roughness: 0.84, metalness: 0.02, normalStrength: 1.4, roughnessSpread: 0.10 },
  sky:               { file: 'sky.webp',               tileM: [1.0, 1.0], roughness: 1.00, metalness: 0.00, normalStrength: 0.0, roughnessSpread: 0.00 },
  // Interior surfaces
  wood_panelling:    { file: 'wood_panelling.webp',    tileM: [3.0, 3.0], roughness: 0.42, metalness: 0.06, normalStrength: 2.3, roughnessSpread: 0.18 },
  wallpaper_green:   { file: 'wallpaper_green.webp',   tileM: [2.6, 2.6], roughness: 0.76, metalness: 0.04, normalStrength: 1.6, roughnessSpread: 0.14 },
  wallpaper_rose:    { file: 'wallpaper_rose.webp',    tileM: [2.6, 2.6], roughness: 0.78, metalness: 0.04, normalStrength: 1.5, roughnessSpread: 0.14 },
  cellar_brick:      { file: 'cellar_brick.webp',      tileM: [3.2, 3.2], roughness: 0.88, metalness: 0.02, normalStrength: 3.2, roughnessSpread: 0.14 },
  parquet_floor:     { file: 'parquet_floor.webp',     tileM: [3.2, 3.2], roughness: 0.34, metalness: 0.06, normalStrength: 1.7, roughnessSpread: 0.16 },
  floorboards:       { file: 'floorboards.webp',       tileM: [3.2, 3.2], roughness: 0.50, metalness: 0.04, normalStrength: 2.2, roughnessSpread: 0.18 },
  encaustic_tiles:   { file: 'encaustic_tiles.webp',   tileM: [2.8, 2.8], roughness: 0.30, metalness: 0.08, normalStrength: 1.8, roughnessSpread: 0.18 },
  carpet_red:        { file: 'carpet_red.webp',        tileM: [3.2, 3.2], roughness: 0.94, metalness: 0.00, normalStrength: 1.8, roughnessSpread: 0.08 },
} as const satisfies Record<string, PaintedSpec>;

export type PaintedName = keyof typeof PAINTED_SPECS;

export function paintedTileSize(name: PaintedName): readonly [number, number] {
  return PAINTED_SPECS[name].tileM;
}

let globalMaxAnisotropy = 4;
const liveInstances = new Set<PaintedTextures>();

/** Sets anisotropy across all active PaintedTextures instances once the renderer is ready. */
export function setTextureMaxAnisotropy(aniso: number): void {
  globalMaxAnisotropy = Math.max(1, Math.min(16, Math.floor(aniso)));
  liveInstances.forEach((inst) => inst.applyAnisotropy(globalMaxAnisotropy));
}

function buildDerivedPbrCanvases(
  img: CanvasImageSource & { width?: number; height?: number },
  spec: PaintedSpec,
): { normalCanvas: HTMLCanvasElement; roughCanvas: HTMLCanvasElement } | null {
  if (typeof document === 'undefined' || spec.normalStrength <= 0) return null;
  const srcW = (img as HTMLImageElement).naturalWidth || img.width || 256;
  const srcH = (img as HTMLImageElement).naturalHeight || img.height || 256;
  const w = Math.min(256, srcW);
  const h = Math.min(256, srcH);

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = w;
  sampleCanvas.height = h;
  const sCtx = sampleCanvas.getContext('2d');
  if (!sCtx) return null;
  sCtx.drawImage(img, 0, 0, w, h);
  let srcData: Uint8ClampedArray;
  try {
    srcData = sCtx.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }

  const lum = new Float32Array(w * h);
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
    lum[i] = (srcData[p] * 0.299 + srcData[p + 1] * 0.587 + srcData[p + 2] * 0.114) / 255;
  }

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = w;
  normalCanvas.height = h;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(w, h);
  const nOut = nImg.data;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(w, h);
  const rOut = rImg.data;

  const strength = spec.normalStrength;
  const baseR = spec.roughness;
  const spread = spec.roughnessSpread;

  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;

      const tl = lum[ym * w + xm];
      const tc = lum[ym * w + x];
      const tr = lum[ym * w + xp];
      const ml = lum[y * w + xm];
      const mc = lum[y * w + x];
      const mr = lum[y * w + xp];
      const bl = lum[yp * w + xm];
      const bc = lum[yp * w + x];
      const br = lum[yp * w + xp];

      const dx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      nOut[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nOut[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nOut[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nOut[idx + 3] = 255;

      const edgeMag = Math.min(1, Math.hypot(dx, dy) * 1.4);
      const roughVal = Math.max(
        0.14,
        Math.min(0.98, baseR + (0.5 - mc) * spread + edgeMag * spread * 0.45),
      );
      const rv = Math.round(roughVal * 255);
      rOut[idx] = rv;
      rOut[idx + 1] = rv;
      rOut[idx + 2] = rv;
      rOut[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return { normalCanvas, roughCanvas };
}

function makeFlatCanvasTexture(fillStyle: string): THREE.Texture {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = fillStyle;
      ctx.fillRect(0, 0, 2, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
  const tex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeFlatNormal(): THREE.Texture {
  return makeFlatCanvasTexture('rgb(128, 128, 255)');
}

function makeFlatRoughness(roughness: number): THREE.Texture {
  const v = Math.round(Math.max(0, Math.min(1, roughness)) * 255);
  return makeFlatCanvasTexture(`rgb(${v}, ${v}, ${v})`);
}

export interface PaintedPbrOptions {
  color?: THREE.ColorRepresentation;
  roughness?: number;
  metalness?: number;
  normalScale?: number;
  side?: THREE.Side;
  envMapIntensity?: number;
  alphaTest?: number;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
}

export class PaintedTextures {
  readonly base: string;
  private readonly loader = new THREE.TextureLoader();
  private readonly cache = new Map<PaintedName, THREE.Texture>();
  private readonly normals = new Map<PaintedName, THREE.Texture>();
  private readonly roughnesses = new Map<PaintedName, THREE.Texture>();

  constructor(base = `${import.meta.env.BASE_URL}assets/textures/`) {
    this.base = base.endsWith('/') ? base : `${base}/`;
    liveInstances.add(this);
  }

  private ensureDerived(name: PaintedName): { normal: THREE.Texture; rough: THREE.Texture } {
    let normal = this.normals.get(name);
    let rough = this.roughnesses.get(name);
    if (!normal) {
      normal = makeFlatNormal();
      normal.anisotropy = globalMaxAnisotropy;
      this.normals.set(name, normal);
    }
    if (!rough) {
      rough = makeFlatRoughness(PAINTED_SPECS[name].roughness);
      rough.anisotropy = globalMaxAnisotropy;
      this.roughnesses.set(name, rough);
    }
    return { normal, rough };
  }

  get(name: PaintedName): THREE.Texture {
    const hit = this.cache.get(name);
    if (hit) return hit;

    const spec = PAINTED_SPECS[name];
    this.ensureDerived(name);

    const tex = this.loader.load(`${this.base}${spec.file}`, (loaded) => {
      if (spec.normalStrength > 0 && loaded.image) {
        const derived = buildDerivedPbrCanvases(loaded.image, spec);
        if (derived) {
          const nTex = this.normals.get(name);
          if (nTex) {
            nTex.dispose();
            nTex.image = derived.normalCanvas;
            nTex.colorSpace = THREE.NoColorSpace;
            nTex.anisotropy = globalMaxAnisotropy;
            nTex.needsUpdate = true;
          }
          const rTex = this.roughnesses.get(name);
          if (rTex) {
            rTex.dispose();
            rTex.image = derived.roughCanvas;
            rTex.colorSpace = THREE.NoColorSpace;
            rTex.anisotropy = globalMaxAnisotropy;
            rTex.needsUpdate = true;
          }
        }
      }
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = name === 'sky' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = globalMaxAnisotropy;
    this.cache.set(name, tex);
    return tex;
  }

  getNormal(name: PaintedName): THREE.Texture {
    this.get(name);
    return this.ensureDerived(name).normal;
  }

  getRoughness(name: PaintedName): THREE.Texture {
    this.get(name);
    return this.ensureDerived(name).rough;
  }

  createPbrMaterial(name: PaintedName, opts: PaintedPbrOptions = {}): THREE.MeshStandardMaterial {
    const spec = PAINTED_SPECS[name];
    const hasMaps = spec.normalStrength > 0;
    const nScale = opts.normalScale ?? 0.85;
    return new THREE.MeshStandardMaterial({
      map: this.get(name),
      normalMap: hasMaps ? this.getNormal(name) : null,
      normalScale: new THREE.Vector2(nScale, nScale),
      roughnessMap: hasMaps ? this.getRoughness(name) : null,
      roughness: hasMaps ? 1.0 : (opts.roughness ?? spec.roughness),
      metalness: opts.metalness ?? spec.metalness,
      color: opts.color ?? 0xffffff,
      side: opts.side ?? THREE.FrontSide,
      alphaTest: opts.alphaTest ?? 0,
      envMapIntensity: opts.envMapIntensity ?? 0.88,
      polygonOffset: opts.polygonOffset ?? false,
      polygonOffsetFactor: opts.polygonOffsetFactor ?? 0,
    });
  }

  applyAnisotropy(aniso: number): void {
    const apply = (t: THREE.Texture) => {
      t.anisotropy = aniso;
      t.needsUpdate = true;
    };
    this.cache.forEach(apply);
    this.normals.forEach(apply);
    this.roughnesses.forEach(apply);
  }

  dispose(): void {
    liveInstances.delete(this);
    this.cache.forEach((t) => t.dispose());
    this.normals.forEach((t) => t.dispose());
    this.roughnesses.forEach((t) => t.dispose());
    this.cache.clear();
    this.normals.clear();
    this.roughnesses.clear();
  }
}
