import * as THREE from 'three';
import manifest from '../../public/assets/textures/manifest.json';

/**
 * The remaster's hand-painted texture set (tools/textures, exported to
 * public/assets/textures with manifest.json). Each entry says how much of the
 * world one copy covers (tile_m, metres), so surfaces are mapped at true size
 * instead of stretching one picture over a whole building.
 */

export type PaintedName = keyof typeof manifest;

export interface PaintedEntry {
  file: string;
  mode: 'tile' | 'facade' | 'band' | 'sky' | 'stripes';
  /** Metres covered by one copy: [width, height] */
  tile_m: [number, number];
  px: [number, number];
  /** Average colour, shown until the picture has loaded */
  avg?: string;
}

const ENTRIES = manifest as unknown as Record<PaintedName, PaintedEntry>;

function placeholder(colour: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 2;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, 2, 2);
  return c;
}

export function paintedEntry(name: PaintedName): PaintedEntry {
  return ENTRIES[name];
}

/** Metres covered by one copy of the texture, [width, height]. */
export function paintedTileSize(name: PaintedName): [number, number] {
  return ENTRIES[name].tile_m;
}

export class PaintedTextures {
  private readonly cache = new Map<PaintedName, THREE.Texture>();
  private readonly loader = typeof Image !== 'undefined' ? new THREE.ImageLoader() : null;

  /** base: where the .webp files are served, relative to the page */
  constructor(
    /** Folder the painted textures load from; the sculpted models sit beside it in ../models/. */
    readonly base = './assets/textures/',
    private readonly anisotropy = 4,
  ) {}

  /**
   * The texture, loading on first use. It is usable at once: until the picture
   * arrives it shows the picture's average colour, so nothing renders black.
   */
  get(name: PaintedName): THREE.Texture {
    const hit = this.cache.get(name);
    if (hit) return hit;
    const entry = ENTRIES[name];
    const tex = new THREE.Texture<HTMLCanvasElement | HTMLImageElement>(placeholder(entry.avg ?? '#c8b89a') ?? undefined);
    tex.needsUpdate = tex.image != null;
    this.loader?.load(this.base + entry.file, (img) => {
      // The placeholder's GPU storage is fixed at 2 x 2: release it so the
      // picture is uploaded afresh at its own size
      tex.dispose();
      tex.image = img;
      tex.needsUpdate = true;
    });
    tex.name = `painted_${name}`;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.anisotropy;
    tex.wrapS = THREE.RepeatWrapping;
    // Ground-floor bands repeat sideways only: clamping stops the pavement
    // line bleeding into the top edge when the band is sampled near v = 1
    tex.wrapT =
      entry.mode === 'band' || entry.mode === 'sky' || entry.mode === 'stripes'
        ? THREE.ClampToEdgeWrapping
        : THREE.RepeatWrapping;
    if (entry.mode === 'sky') {
      // Seen big and rarely minified: skip mipmaps (saves a third of its memory)
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
    }
    this.cache.set(name, tex);
    return tex;
  }

  /** Approximate GPU memory of what has been requested so far, in bytes. */
  estimatedBytes(): number {
    let total = 0;
    for (const [name] of this.cache) {
      const { px, mode } = ENTRIES[name];
      total += px[0] * px[1] * 4 * (mode === 'sky' ? 1 : 4 / 3);
    }
    return total;
  }

  dispose(): void {
    for (const tex of this.cache.values()) tex.dispose();
    this.cache.clear();
  }
}
