import * as THREE from 'three';

/**
 * High-resolution illustrated Edwardian storybook faces for the sculpted heads used by the
 * player, citizens, constables, mission givers and Parliament members.
 *
 * Three.js SphereGeometry maps u = 0.25 to the +Z side of the head (forward), and v = 0.5
 * to the equator. Because faces are tinted by each character's skin tone in the shader when
 * painted onto a white base, shading is painted as soft warm tints and clean storybook ink.
 */
export type FaceArchetype = 'lady' | 'gent' | 'constable' | 'worker';

export interface FaceTextureOptions {
  /** Background (skin). Use '#ffffff' for instanced heads tinted by per-instance skin colour. */
  skin: string;
  /** Hair colour, or null for no painted hair (3D sculpted hair sits over the head). */
  hair: string | null;
  /** Character archetype controlling brows, eyes, lashes, iris tint and expression. */
  archetype?: FaceArchetype;
  /** Feature ink colour (eyes, lashes, brows). */
  ink?: string;
  /** Mouth / lip colour. */
  lip?: string;
  /** Cheek blush fill. */
  cheek?: string;
  /** Iris colour for expressive storybook eyes. */
  iris?: string;
  size?: number;
}

export function paintFace(ctx: CanvasRenderingContext2D, w: number, h: number, opts: FaceTextureOptions): void {
  const archetype: FaceArchetype = opts.archetype ?? 'lady';
  const ink = opts.ink ?? (archetype === 'lady' ? '#241816' : '#221712');
  const lip =
    opts.lip ??
    (archetype === 'lady'
      ? '#b4534c'
      : archetype === 'constable'
        ? '#8b4942'
        : archetype === 'worker'
          ? '#a35648'
          : '#985046');
  const cheek =
    opts.cheek ??
    (archetype === 'lady'
      ? 'rgba(228, 126, 114, 0.36)'
      : archetype === 'worker'
        ? 'rgba(218, 122, 98, 0.28)'
        : 'rgba(210, 120, 102, 0.18)');
  const iris =
    opts.iris ??
    (archetype === 'lady'
      ? '#3f6278'
      : archetype === 'constable'
        ? '#39556c'
        : archetype === 'worker'
          ? '#5b4a34'
          : '#495a4b');

  ctx.fillStyle = opts.skin;
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.25; // facing +Z
  const sx = w / 256; // scale relative to 256x128 base layout
  const sy = h / 128;

  // Soft warm ambient shading under the jaw, temples and eye sockets so the face feels
  // painted and sculptural rather than a flat plastic sphere.
  const jawGrad = ctx.createLinearGradient(0, h * 0.68, 0, h * 0.96);
  jawGrad.addColorStop(0, 'rgba(135, 86, 68, 0)');
  jawGrad.addColorStop(1, 'rgba(110, 68, 52, 0.24)');
  ctx.fillStyle = jawGrad;
  ctx.fillRect(0, h * 0.68, w, h * 0.32);

  // Subtle forehead warmth & brow-to-temple modelling
  const browGrad = ctx.createRadialGradient(cx, 54 * sy, 8 * sx, cx, 56 * sy, 52 * sx);
  browGrad.addColorStop(0, 'rgba(255, 250, 244, 0.14)');
  browGrad.addColorStop(0.7, 'rgba(255, 248, 240, 0)');
  browGrad.addColorStop(1, 'rgba(140, 92, 72, 0.12)');
  ctx.fillStyle = browGrad;
  ctx.fillRect(cx - 56 * sx, 22 * sy, 112 * sx, 84 * sy);

  if (opts.hair) {
    ctx.fillStyle = opts.hair;
    ctx.fillRect(w * 0.47, 0, w * 0.56, h * 0.62);
    ctx.fillRect(0, 0, w * 0.03, h * 0.62);
    ctx.fillRect(0, 0, w, h * 0.27);
    ctx.beginPath();
    ctx.moveTo(cx - 44 * sx, h * 0.27);
    ctx.quadraticCurveTo(cx - 22 * sx, h * 0.43, cx - 2 * sx, h * 0.27);
    ctx.lineTo(cx + 2 * sx, h * 0.27);
    ctx.quadraticCurveTo(cx + 22 * sx, h * 0.43, cx + 44 * sx, h * 0.27);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 62 * sx, h * 0.25, 16 * sx, h * 0.3);
    ctx.fillRect(cx + 46 * sx, h * 0.25, 16 * sx, h * 0.3);
  }

  // Softly blended rosy cheeks (radial gradient so there are no harsh sticker circles)
  for (const side of [-1, 1]) {
    const rx = cx + side * 20.5 * sx;
    const ry = 71 * sy;
    const g = ctx.createRadialGradient(rx, ry, 1 * sx, rx, ry, 10.5 * sx);
    g.addColorStop(0, cheek);
    g.addColorStop(1, 'rgba(220, 110, 100, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(rx, ry, 10.5 * sx, 7.2 * sy, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle eye-socket soft shadow right below the brow
  ctx.fillStyle = 'rgba(130, 84, 68, 0.14)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * 12.5 * sx, 54 * sy, 8.2 * sx, 5.2 * sy, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Expressive storybook eyes: white sclera, tinted iris, dark pupil, upper lid & catchlights
  const eyeY = 57.5 * sy;
  const eyeSpacing = 12.4 * sx;
  const eyeRx = (archetype === 'lady' ? 5.6 : 5.1) * sx;
  const eyeRy = (archetype === 'lady' ? 4.4 : 3.8) * sy;

  for (const side of [-1, 1]) {
    const ex = cx + side * eyeSpacing;

    // Warm off-white sclera
    ctx.fillStyle = '#fbf7f0';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Coloured iris clipped neatly inside the sclera
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
    ctx.clip();

    const irisR = (archetype === 'lady' ? 3.2 : 2.8) * sx;
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 0.2 * sy, irisR, 0, Math.PI * 2);
    ctx.fill();

    // Dark iris outer ring for storybook clarity
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(0.8, 0.9 * sx);
    ctx.stroke();

    // Deep pupil
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 0.2 * sy, irisR * 0.56, 0, Math.PI * 2);
    ctx.fill();

    // Upper eyelid shadow across top of iris
    ctx.fillStyle = 'rgba(34, 22, 18, 0.2)';
    ctx.fillRect(ex - eyeRx, eyeY - eyeRy, eyeRx * 2, eyeRy * 0.55);

    // Primary & secondary bright specular catchlights
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.beginPath();
    ctx.arc(ex + 1.15 * sx, eyeY - 1.15 * sy, 1.15 * sx, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.arc(ex - 1.2 * sx, eyeY + 1.15 * sy, 0.6 * sx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp upper eyelid ink arch + subtle lower lid line
    ctx.strokeStyle = ink;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.1, (archetype === 'lady' ? 2.0 : 1.75) * sx);
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeRx * 1.03, eyeRy * 1.02, 0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56, 36, 30, 0.35)';
    ctx.lineWidth = Math.max(0.7, 0.85 * sx);
    ctx.beginPath();
    ctx.ellipse(ex, eyeY + 0.3 * sy, eyeRx * 0.88, eyeRy * 0.95, 0, Math.PI * 0.14, Math.PI * 0.86);
    ctx.stroke();

    // Eyelid crease line above the eye
    ctx.strokeStyle = 'rgba(110, 68, 54, 0.34)';
    ctx.lineWidth = Math.max(0.7, 0.9 * sx);
    ctx.beginPath();
    ctx.moveTo(ex - side * 4.2 * sx, eyeY - 5.1 * sy);
    ctx.quadraticCurveTo(ex, eyeY - 6.8 * sy, ex + side * 4.8 * sx, eyeY - 4.7 * sy);
    ctx.stroke();

    // Graceful outer eyelashes for ladies
    if (archetype === 'lady') {
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1, 1.45 * sx);
      ctx.beginPath();
      ctx.moveTo(ex + side * (eyeRx - 0.5 * sx), eyeY - 1.1 * sy);
      ctx.lineTo(ex + side * (eyeRx + 2.8 * sx), eyeY - 3.0 * sy);
      ctx.stroke();
      ctx.lineWidth = Math.max(0.8, 1.1 * sx);
      ctx.beginPath();
      ctx.moveTo(ex + side * (eyeRx - 0.3 * sx), eyeY + 0.2 * sy);
      ctx.lineTo(ex + side * (eyeRx + 2.0 * sx), eyeY - 1.0 * sy);
      ctx.stroke();
    }
  }

  // Sculpted eyebrows matching each character's personality
  ctx.strokeStyle = ink;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    if (archetype === 'lady') {
      ctx.lineWidth = Math.max(1.2, 1.95 * sx);
      ctx.moveTo(cx + side * 6.0 * sx, 48.2 * sy);
      ctx.quadraticCurveTo(cx + side * 12.8 * sx, 44.2 * sy, cx + side * 19.8 * sx, 47.2 * sy);
    } else if (archetype === 'constable') {
      // Determined angled Edwardian policeman brows
      ctx.lineWidth = Math.max(1.6, 3.1 * sx);
      ctx.moveTo(cx + side * 5.2 * sx, 49.4 * sy);
      ctx.quadraticCurveTo(cx + side * 12.5 * sx, 45.8 * sy, cx + side * 19.6 * sx, 46.8 * sy);
    } else if (archetype === 'worker') {
      ctx.lineWidth = Math.max(1.5, 2.7 * sx);
      ctx.moveTo(cx + side * 5.8 * sx, 47.5 * sy);
      ctx.quadraticCurveTo(cx + side * 12.5 * sx, 44.8 * sy, cx + side * 19.4 * sx, 47.4 * sy);
    } else {
      // Dignified gentleman brows
      ctx.lineWidth = Math.max(1.5, 2.8 * sx);
      ctx.moveTo(cx + side * 5.5 * sx, 48.0 * sy);
      ctx.quadraticCurveTo(cx + side * 12.4 * sx, 45.2 * sy, cx + side * 19.6 * sx, 46.8 * sy);
    }
    ctx.stroke();
  }

  // Nose bridge shading & soft under-nose shadow (works alongside the 3D sculpted nose!)
  ctx.fillStyle = 'rgba(130, 78, 58, 0.24)';
  ctx.beginPath();
  ctx.ellipse(cx, 70.5 * sy, 4.2 * sx, 2.0 * sy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(105, 62, 46, 0.48)';
  ctx.lineWidth = Math.max(0.9, 1.3 * sx);
  ctx.beginPath();
  ctx.moveTo(cx + 1.2 * sx, 59.5 * sy);
  ctx.quadraticCurveTo(cx + 3.2 * sx, 66.5 * sy, cx - 0.8 * sx, 69.2 * sy);
  ctx.stroke();

  // Expressive sculpted mouth (upper bow + lower lip shadow)
  if (archetype === 'lady') {
    // Soft painted upper lip bow & warm smile
    ctx.fillStyle = lip;
    ctx.beginPath();
    ctx.moveTo(cx - 7.8 * sx, 80.2 * sy);
    ctx.quadraticCurveTo(cx - 3.2 * sx, 77.6 * sy, cx, 79.0 * sy);
    ctx.quadraticCurveTo(cx + 3.2 * sx, 77.6 * sy, cx + 7.8 * sx, 80.2 * sy);
    ctx.quadraticCurveTo(cx, 84.8 * sy, cx - 7.8 * sx, 80.2 * sy);
    ctx.closePath();
    ctx.fill();

    // Smile parting line
    ctx.strokeStyle = 'rgba(72, 28, 24, 0.55)';
    ctx.lineWidth = Math.max(0.8, 1.15 * sx);
    ctx.beginPath();
    ctx.moveTo(cx - 7.4 * sx, 80.2 * sy);
    ctx.quadraticCurveTo(cx, 82.6 * sy, cx + 7.4 * sx, 80.2 * sy);
    ctx.stroke();

    // Soft highlight on lower lip
    ctx.fillStyle = 'rgba(255, 245, 240, 0.35)';
    ctx.beginPath();
    ctx.ellipse(cx, 82.4 * sy, 3.0 * sx, 1.0 * sy, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (archetype === 'constable') {
    // Resolute straight-set Edwardian mouth (sits cleanly beneath handlebar moustache)
    ctx.strokeStyle = lip;
    ctx.lineWidth = Math.max(1.2, 2.2 * sx);
    ctx.beginPath();
    ctx.moveTo(cx - 6.8 * sx, 81.2 * sy);
    ctx.quadraticCurveTo(cx, 82.4 * sy, cx + 6.8 * sx, 81.2 * sy);
    ctx.stroke();
  } else {
    // Warm, confident smile for gents & workers
    ctx.strokeStyle = lip;
    ctx.lineWidth = Math.max(1.2, 2.2 * sx);
    ctx.beginPath();
    ctx.moveTo(cx - 7.4 * sx, 79.8 * sy);
    ctx.quadraticCurveTo(cx, 84.4 * sy, cx + 7.4 * sx, 79.8 * sy);
    ctx.stroke();
  }

  // Subtle chin dimple shadow right below lower lip
  ctx.fillStyle = 'rgba(130, 82, 64, 0.2)';
  ctx.beginPath();
  ctx.ellipse(cx, 86.2 * sy, 3.6 * sx, 1.2 * sy, 0, 0, Math.PI * 2);
  ctx.fill();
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
