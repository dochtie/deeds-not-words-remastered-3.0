import * as THREE from 'three';

/**
 * Canvas-painted faces for the round heads used by the player and every citizen.
 *
 * Three.js SphereGeometry maps u = 0.25 to the +Z side of the sphere, which is the
 * direction every character faces, so the face is painted centred at x = 25% of the
 * canvas width. v = 0.5 is the equator: eyes sit just above it.
 */
export interface FaceTextureOptions {
  /** Background (skin). Use white for instanced heads that are tinted by instance colour. */
  skin: string;
  /** Hair colour, or null for no painted hair (e.g. under a hat). */
  hair: string | null;
  /** Feature colour (eyes/brows). */
  ink?: string;
  /** Mouth / cheek colour. */
  lip?: string;
  cheek?: string;
  size?: number;
}

export function paintFace(ctx: CanvasRenderingContext2D, w: number, h: number, opts: FaceTextureOptions): void {
  const ink = opts.ink ?? '#2a1d18';
  const lip = opts.lip ?? '#a5483f';
  const cheek = opts.cheek ?? 'rgba(220, 110, 100, 0.32)';

  ctx.fillStyle = opts.skin;
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.25; // facing +Z
  const sx = w / 256; // scale relative to a 256x128 design
  const sy = h / 128;

  if (opts.hair) {
    ctx.fillStyle = opts.hair;
    // Back half of the head + crown
    ctx.fillRect(w * 0.47, 0, w * 0.56, h * 0.62);
    ctx.fillRect(0, 0, w * 0.03, h * 0.62);
    ctx.fillRect(0, 0, w, h * 0.27);
    // Soft swept fringe over the forehead with a centre parting
    ctx.beginPath();
    ctx.moveTo(cx - 44 * sx, h * 0.27);
    ctx.quadraticCurveTo(cx - 22 * sx, h * 0.43, cx - 2 * sx, h * 0.27);
    ctx.lineTo(cx + 2 * sx, h * 0.27);
    ctx.quadraticCurveTo(cx + 22 * sx, h * 0.43, cx + 44 * sx, h * 0.27);
    ctx.closePath();
    ctx.fill();
    // Sides falling past the ears
    ctx.fillRect(cx - 62 * sx, h * 0.25, 16 * sx, h * 0.3);
    ctx.fillRect(cx + 46 * sx, h * 0.25, 16 * sx, h * 0.3);
  }

  // Rosy cheeks
  ctx.fillStyle = cheek;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * 20 * sx, 74 * sy, 7 * sx, 5 * sy, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyebrows
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1, 2.2 * sx);
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * 6 * sx, 47 * sy);
    ctx.quadraticCurveTo(cx + side * 12 * sx, 43 * sy, cx + side * 18 * sx, 46 * sy);
    ctx.stroke();
  }

  // Eyes: dark ovals with a small highlight
  for (const side of [-1, 1]) {
    const ex = cx + side * 12 * sx;
    const ey = 56 * sy;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 3.6 * sx, 4.6 * sy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(ex + 1.2 * sx, ey - 1.6 * sy, 1.2 * sx, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nose hint
  ctx.strokeStyle = 'rgba(120, 70, 50, 0.45)';
  ctx.lineWidth = Math.max(1, 1.6 * sx);
  ctx.beginPath();
  ctx.moveTo(cx + 1 * sx, 60 * sy);
  ctx.quadraticCurveTo(cx + 4 * sx, 68 * sy, cx - 1 * sx, 70 * sy);
  ctx.stroke();

  // Friendly smile
  ctx.strokeStyle = lip;
  ctx.lineWidth = Math.max(1, 2.4 * sx);
  ctx.beginPath();
  ctx.moveTo(cx - 8 * sx, 79 * sy);
  ctx.quadraticCurveTo(cx, 86 * sy, cx + 8 * sx, 79 * sy);
  ctx.stroke();
}

export function createFaceTexture(opts: FaceTextureOptions): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = opts.size ?? 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size / 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  paintFace(ctx, canvas.width, canvas.height, opts);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}
