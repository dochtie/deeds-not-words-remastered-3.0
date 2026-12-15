import * as THREE from 'three';

export interface ProceduralTextureSet {
  chalkSlogan: THREE.CanvasTexture;
  tramRail: THREE.CanvasTexture;
  tramRailNormal: THREE.CanvasTexture;
  tramRailRoughness: THREE.CanvasTexture;
  bunting: THREE.CanvasTexture;
  posterVotes: THREE.Texture;
  dispose(): void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D canvas context for procedural textures');
  }
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  wrap = true,
  isLinearData = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isLinearData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 6;
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function createTramRailTextureCanvases(): {
  albedo: HTMLCanvasElement;
  normal: HTMLCanvasElement;
  roughness: HTMLCanvasElement;
} {
  const size = 512;
  const [albedo, ctx] = makeCanvas(size, size);
  const [normal, nCtx] = makeCanvas(size, size);
  const [roughness, rCtx] = makeCanvas(size, size);

  // Dark wet mortar base
  ctx.fillStyle = '#332d29';
  ctx.fillRect(0, 0, size, size);
  nCtx.fillStyle = 'rgb(128,128,255)';
  nCtx.fillRect(0, 0, size, size);
  // Rough mortar
  rCtx.fillStyle = 'rgb(228,228,228)';
  rCtx.fillRect(0, 0, size, size);

  const rows = 24;
  const cols = 14;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const h = hash2d(c + 17, r + 11);
      const h2 = hash2d(c * 3 + 5, r * 2 + 19);
      const x = c * colW + offset + 2;
      const y = r * rowH + 2;
      const w = colW - 4;
      const bh = rowH - 4;

      const base = Math.round(92 + h * 42);
      const warm = Math.round(base * (0.93 + h2 * 0.04));
      const cool = Math.round(base * (0.85 + (1 - h2) * 0.06));
      ctx.fillStyle = `rgb(${base}, ${warm}, ${cool})`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, bh, 4);
      ctx.fill();

      // Subtle sunlit crown & recessed bottom edge on each granite sett
      ctx.fillStyle = `rgba(255, 232, 190, ${0.1 + h * 0.12})`;
      ctx.fillRect(x + 3, y + 1, w - 6, 2.5);
      ctx.fillStyle = `rgba(24, 20, 18, ${0.18 + (1 - h) * 0.1})`;
      ctx.fillRect(x + 2, y + bh - 2.5, w - 4, 2.5);

      // Normal bevel for each granite sett
      nCtx.fillStyle = 'rgb(128,175,245)';
      nCtx.fillRect(x + 2, y, w - 4, 3);
      nCtx.fillStyle = 'rgb(128,82,245)';
      nCtx.fillRect(x + 2, y + bh - 3, w - 4, 3);
      nCtx.fillStyle = 'rgb(86,128,245)';
      nCtx.fillRect(x, y + 2, 3, bh - 4);
      nCtx.fillStyle = 'rgb(170,128,245)';
      nCtx.fillRect(x + w - 3, y + 2, 3, bh - 4);

      // Polished granite top catches golden-hour grazing reflection
      const rv = Math.round(135 + (1 - h) * 58);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.beginPath();
      rCtx.roundRect(x + 1, y + 1, w - 2, bh - 2, 3);
      rCtx.fill();
    }
  }

  // Center cobbled tramway track bed
  ctx.fillStyle = 'rgba(38, 33, 30, 0.28)';
  ctx.fillRect(84, 0, size - 168, size);

  // Twin recessed brushed-steel tram rails with crisp grooves and mirror sheen
  const railXs = [128, size - 128];
  for (const rx of railXs) {
    // Iron sleeper channel
    ctx.fillStyle = '#18171a';
    ctx.fillRect(rx - 14, 0, 28, size);
    // Steel running rail
    ctx.fillStyle = '#adb7c2';
    ctx.fillRect(rx - 10, 0, 8, size);
    // Specular rail crown
    ctx.fillStyle = '#e7edf4';
    ctx.fillRect(rx - 8, 0, 4, size);
    // Guard flange
    ctx.fillStyle = '#6f7882';
    ctx.fillRect(rx + 4, 0, 6, size);

    // Normal grooves for the rail channel
    nCtx.fillStyle = 'rgb(64,128,235)';
    nCtx.fillRect(rx - 14, 0, 4, size);
    nCtx.fillStyle = 'rgb(192,128,235)';
    nCtx.fillRect(rx + 10, 0, 4, size);
    nCtx.fillStyle = 'rgb(128,128,255)';
    nCtx.fillRect(rx - 10, 0, 20, size);

    // Highly reflective steel top (roughness ~0.18) vs deep dark groove (~0.85)
    rCtx.fillStyle = 'rgb(215,215,215)';
    rCtx.fillRect(rx - 14, 0, 28, size);
    rCtx.fillStyle = 'rgb(42,42,42)';
    rCtx.fillRect(rx - 10, 0, 8, size);
    rCtx.fillStyle = 'rgb(75,75,75)';
    rCtx.fillRect(rx + 4, 0, 6, size);
  }

  // Center Edinburgh cable-tram conduit slot + brass inspection plates
  ctx.fillStyle = '#1b1a1c';
  ctx.fillRect(size / 2 - 4, 0, 8, size);
  ctx.fillStyle = '#9c865b';
  for (let y = 16; y < size; y += 64) {
    ctx.fillRect(size / 2 - 9, y, 18, 10);
    rCtx.fillStyle = 'rgb(88,88,88)';
    rCtx.fillRect(size / 2 - 9, y, 18, 10);
  }

  return { albedo, normal, roughness };
}

function createBuntingCanvas(): HTMLCanvasElement {
  const width = 512;
  const height = 256;
  const [canvas, ctx] = makeCanvas(width, height);
  ctx.clearRect(0, 0, width, height);

  // Braided dark twine rope along top
  ctx.strokeStyle = '#241c28';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, 20);
  ctx.quadraticCurveTo(width / 2, 50, width, 20);
  ctx.stroke();

  // WSPU Purple, Cream, Green alternating silk pennants with subtle cloth fold & gold stitching
  const colors = ['#6a1b9a', '#faf6ec', '#1b7a43'];
  const shades = ['#4e1274', '#dfd8c7', '#135930'];
  const count = 6;
  const span = width / count;
  for (let i = 0; i < count; i += 1) {
    const x0 = i * span + 5;
    const x1 = (i + 1) * span - 5;
    const xm = (x0 + x1) / 2;
    const topY = 22 + Math.sin(((i + 0.5) / count) * Math.PI) * 18;

    const grad = ctx.createLinearGradient(x0, topY, x1, topY + 150);
    grad.addColorStop(0, colors[i % colors.length]);
    grad.addColorStop(1, shades[i % shades.length]);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x0, topY);
    ctx.lineTo(x1, topY);
    ctx.lineTo(xm, topY + 156);
    ctx.closePath();
    ctx.fill();

    // Subtle gilt trim line
    ctx.strokeStyle = 'rgba(232, 193, 102, 0.75)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = '#18121f';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  return canvas;
}

function createPosterFallbackCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(512, 768);
  ctx.fillStyle = '#f5ecd7';
  ctx.fillRect(0, 0, 512, 768);

  // Subtle parchment grain
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 102, 68, 0.04)' : 'rgba(255, 250, 238, 0.06)';
    ctx.fillRect(0, i * 13, 512, 6);
  }

  ctx.strokeStyle = '#141019';
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, 484, 740);
  ctx.strokeStyle = '#1b7a43';
  ctx.lineWidth = 8;
  ctx.strokeRect(28, 28, 456, 712);

  ctx.fillStyle = '#6a1b9a';
  ctx.fillRect(36, 36, 440, 172);
  ctx.fillStyle = '#faf8f2';
  ctx.font = 'bold 74px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('VOTES', 256, 118);
  ctx.fillStyle = '#f8cc74';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText('FOR WOMEN', 256, 180);

  ctx.fillStyle = '#e89d3c';
  ctx.beginPath();
  ctx.arc(256, 390, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#141019';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#6a1b9a';
  ctx.fillRect(160, 330, 192, 40);
  ctx.fillStyle = '#faf8f2';
  ctx.fillRect(160, 370, 192, 40);
  ctx.fillStyle = '#1b7a43';
  ctx.fillRect(160, 410, 192, 40);
  ctx.strokeRect(160, 330, 192, 120);

  ctx.fillStyle = '#1b7a43';
  ctx.fillRect(36, 560, 440, 82);
  ctx.fillStyle = '#faf8f2';
  ctx.font = 'bold 40px Georgia, serif';
  ctx.fillText('DEEDS NOT WORDS', 256, 616);

  ctx.fillStyle = '#3f0e60';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('★ 1909 ★', 256, 704);
  return canvas;
}

function createChalkSloganCanvas(): HTMLCanvasElement {
  const w = 512;
  const h = 192;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(250, 248, 242, 0.88)';
  ctx.lineWidth = 6;
  ctx.setLineDash([14, 6]);
  ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(138, 63, 194, 0.82)';
  ctx.fillRect(34, 30, w - 68, 12);
  ctx.fillStyle = 'rgba(34, 150, 82, 0.82)';
  ctx.fillRect(34, h - 42, w - 68, 12);

  ctx.fillStyle = 'rgba(255, 253, 246, 0.96)';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VOTES FOR WOMEN!', w / 2, 86);

  ctx.fillStyle = 'rgba(244, 212, 126, 0.94)';
  ctx.font = 'bold 24px Georgia, serif';
  ctx.fillText('DEEDS NOT WORDS • 1909', w / 2, 132);
  return canvas;
}

export function createProceduralTextures(): ProceduralTextureSet {
  const chalkSlogan = finalizeTexture(createChalkSloganCanvas(), 1, 1, false);
  const tramCanvases = createTramRailTextureCanvases();
  const tramRail = finalizeTexture(tramCanvases.albedo, 1, 1, true, false);
  const tramRailNormal = finalizeTexture(tramCanvases.normal, 1, 1, true, true);
  const tramRailRoughness = finalizeTexture(tramCanvases.roughness, 1, 1, true, true);
  const bunting = finalizeTexture(createBuntingCanvas(), 4, 1, true);

  const posterCanvas = createPosterFallbackCanvas();
  const posterVotes = finalizeTexture(posterCanvas, 1, 1, false);

  let disposed = false;
  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (disposed) return;
      const ctx = posterCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, posterCanvas.width, posterCanvas.height);
        ctx.drawImage(img, 0, 0, posterCanvas.width, posterCanvas.height);
        posterVotes.needsUpdate = true;
      }
    };
    img.onerror = () => {
      // Keep crisp procedural fallback poster texture silently
    };
    img.src = './assets/art/poster_votes.png';
  }

  return {
    chalkSlogan,
    tramRail,
    tramRailNormal,
    tramRailRoughness,
    bunting,
    posterVotes,
    dispose() {
      disposed = true;
      chalkSlogan.dispose();
      tramRail.dispose();
      tramRailNormal.dispose();
      tramRailRoughness.dispose();
      bunting.dispose();
      posterVotes.dispose();
    },
  };
}
