import * as THREE from 'three';

export interface ProceduralTextureSet {
  cobblestone: THREE.Texture;
  cobblestoneNormal: THREE.Texture;
  pavement: THREE.Texture;
  pavementNormal: THREE.Texture;
  chalkSlogan: THREE.CanvasTexture;
  tramRail: THREE.Texture;
  tramRailNormal: THREE.Texture;
  sandstone: THREE.Texture;
  sandstoneNormal: THREE.Texture;
  redBrick: THREE.Texture;
  redBrickNormal: THREE.Texture;
  shopfront: THREE.Texture;
  shopfrontNormal: THREE.Texture;
  slateRoof: THREE.Texture;
  slateRoofNormal: THREE.Texture;
  gardenGrass: THREE.Texture;
  gardenGrassNormal: THREE.Texture;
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
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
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

function createCobblestoneCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#3d3733';
  ctx.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 10;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const h = hash2d(c + 13, r + 7);
      const x = c * colW + offset + 1.5;
      const y = r * rowH + 1.5;
      const w = colW - 3;
      const bh = rowH - 3;

      const base = Math.round(92 + h * 34);
      const warm = Math.round(base * 0.94);
      const cool = Math.round(base * 0.86);
      ctx.fillStyle = `rgb(${base}, ${warm}, ${cool})`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, bh, 3);
      ctx.fill();

      // Subtle golden-hour top bevel highlight
      ctx.fillStyle = `rgba(255, 224, 175, ${0.08 + h * 0.1})`;
      ctx.fillRect(x + 2, y + 1, w - 4, 2);
    }
  }
  return canvas;
}

function createTramRailCanvas(): HTMLCanvasElement {
  const canvas = createCobblestoneCanvas();
  const ctx = canvas.getContext('2d')!;
  const size = canvas.width;

  // Center cobbled tramway strip tint
  ctx.fillStyle = 'rgba(42, 37, 34, 0.25)';
  ctx.fillRect(42, 0, size - 84, size);

  // Twin recessed steel tram rails
  const railXs = [64, size - 64];
  for (const rx of railXs) {
    ctx.fillStyle = '#1b1a1c';
    ctx.fillRect(rx - 7, 0, 14, size);
    ctx.fillStyle = '#adb4bc';
    ctx.fillRect(rx - 5, 0, 4, size);
    ctx.fillStyle = '#dfe5ec';
    ctx.fillRect(rx - 4, 0, 2, size);
    ctx.fillStyle = '#737a82';
    ctx.fillRect(rx + 2, 0, 3, size);
  }

  // Subtle brass sleeper studs along center conduit
  ctx.fillStyle = '#8b7752';
  for (let y = 12; y < size; y += 32) {
    ctx.fillRect(size / 2 - 3, y, 6, 4);
  }
  return canvas;
}

function createSandstoneCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#cbb38a';
  ctx.fillRect(0, 0, size, size);

  // Scottish Craigleith ashlar sandstone courses
  const rows = 12;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const h = hash2d(c + 29, r + 5);
      const shade = Math.round(196 + h * 26);
      ctx.fillStyle = `rgb(${shade}, ${Math.round(shade * 0.88)}, ${Math.round(shade * 0.67)})`;
      ctx.fillRect(c * colW + offset + 1, r * rowH + 1, colW - 2, rowH - 2);
    }
  }

  // Decorative stone string-course band
  ctx.fillStyle = '#b4986c';
  ctx.fillRect(0, 118, size, 10);
  ctx.fillStyle = '#e5d4b1';
  ctx.fillRect(0, 116, size, 3);

  // Two rows of Edwardian sash windows with warm interior gaslight
  const winCols = [34, 108, 182];
  const winRows = [26, 146];
  for (const wy of winRows) {
    for (const wx of winCols) {
      // Stone lintel & sill
      ctx.fillStyle = '#e6d7b8';
      ctx.fillRect(wx - 5, wy - 8, 50, 8);
      ctx.fillRect(wx - 4, wy + 72, 48, 7);
      // Dark timber frame
      ctx.fillStyle = '#2b2421';
      ctx.fillRect(wx, wy, 40, 72);
      // Warm amber gaslit panes
      const lit = hash2d(wx, wy) > 0.22;
      ctx.fillStyle = lit ? '#f2c777' : '#4a5568';
      ctx.fillRect(wx + 4, wy + 4, 32, 64);
      if (lit) {
        ctx.fillStyle = 'rgba(255, 245, 205, 0.45)';
        ctx.fillRect(wx + 6, wy + 6, 12, 26);
      }
      // Sash mullions
      ctx.fillStyle = '#2b2421';
      ctx.fillRect(wx + 19, wy, 3, 72);
      ctx.fillRect(wx, wy + 34, 40, 4);
    }
  }
  return canvas;
}

function createRedBrickCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#6f5c52';
  ctx.fillRect(0, 0, size, size);

  const rows = 20;
  const cols = 8;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const h = hash2d(c + 41, r + 17);
      const red = Math.round(138 + h * 36);
      const grn = Math.round(52 + h * 20);
      const blu = Math.round(38 + h * 16);
      ctx.fillStyle = `rgb(${red}, ${grn}, ${blu})`;
      ctx.fillRect(c * colW + offset + 1, r * rowH + 1, colW - 2, rowH - 2);
    }
  }

  // Cream sandstone belt course
  ctx.fillStyle = '#dfd0b3';
  ctx.fillRect(0, 120, size, 9);

  // Industrial Victorian arched windows
  const winCols = [34, 108, 182];
  const winRows = [28, 148];
  for (const wy of winRows) {
    for (const wx of winCols) {
      ctx.fillStyle = '#e2d3b8';
      ctx.fillRect(wx - 4, wy - 7, 48, 7);
      ctx.fillRect(wx - 4, wy + 70, 48, 6);
      ctx.fillStyle = '#251c1c';
      ctx.fillRect(wx, wy, 40, 70);
      const lit = hash2d(wx + 3, wy + 9) > 0.25;
      ctx.fillStyle = lit ? '#f0be6e' : '#3d4756';
      ctx.fillRect(wx + 4, wy + 4, 32, 62);
      ctx.fillStyle = '#251c1c';
      ctx.fillRect(wx + 19, wy, 3, 70);
      ctx.fillRect(wx, wy + 24, 40, 3);
      ctx.fillRect(wx, wy + 46, 40, 3);
    }
  }
  return canvas;
}

function createShopfrontCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  // Upper half: warm cream Edwardian plaster & sash windows
  ctx.fillStyle = '#dec9a4';
  ctx.fillRect(0, 0, size, 128);
  for (const wx of [28, 106, 184]) {
    ctx.fillStyle = '#26211e';
    ctx.fillRect(wx, 20, 44, 76);
    ctx.fillStyle = '#f3ca7d';
    ctx.fillRect(wx + 4, 24, 36, 68);
    ctx.fillStyle = '#26211e';
    ctx.fillRect(wx + 21, 20, 3, 76);
    ctx.fillRect(wx, 56, 44, 4);
  }

  // Timber fascia signboard (deep Edwardian bottle green with gold trim)
  ctx.fillStyle = '#154731';
  ctx.fillRect(0, 114, size, 30);
  ctx.fillStyle = '#f0b429';
  ctx.fillRect(0, 114, size, 3);
  ctx.fillRect(0, 141, size, 3);
  ctx.fillStyle = '#faf8f2';
  ctx.font = 'bold 14px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('TEA ROOMS & BOOKSELLERS', size / 2, 134);

  // Striped Edwardian awning
  const stripeW = 16;
  for (let x = 0; x < size; x += stripeW) {
    ctx.fillStyle = (x / stripeW) % 2 === 0 ? '#6a1b9a' : '#faf8f2';
    ctx.fillRect(x, 144, stripeW, 22);
  }
  ctx.fillStyle = '#1b7a43';
  ctx.fillRect(0, 163, size, 5);

  // Ground-floor glowing shop display bays & timber pilasters
  ctx.fillStyle = '#1d362a';
  ctx.fillRect(0, 168, size, 88);
  for (const bx of [16, 142]) {
    ctx.fillStyle = '#ffe099';
    ctx.fillRect(bx, 176, 98, 68);
    ctx.fillStyle = 'rgba(255, 250, 228, 0.42)';
    ctx.fillRect(bx + 6, 180, 34, 60);
    ctx.strokeStyle = '#1d362a';
    ctx.lineWidth = 3;
    ctx.strokeRect(bx, 176, 98, 68);
    ctx.beginPath();
    ctx.moveTo(bx + 49, 176);
    ctx.lineTo(bx + 49, 244);
    ctx.stroke();
  }
  return canvas;
}

function createSlateRoofCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#363f4c';
  ctx.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 8;
  const rowH = size / rows;
  const colW = size / cols;
  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const h = hash2d(c + 3, r + 19);
      const base = Math.round(58 + h * 26);
      ctx.fillStyle = `rgb(${base}, ${Math.round(base * 1.1)}, ${Math.round(base * 1.28)})`;
      ctx.fillRect(c * colW + offset + 1, r * rowH + 1, colW - 2, rowH - 2);
      ctx.fillStyle = 'rgba(18, 22, 28, 0.35)';
      ctx.fillRect(c * colW + offset, (r + 1) * rowH - 2, colW, 2);
    }
  }
  return canvas;
}

function createGardenGrassCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#477a42';
  ctx.fillRect(0, 0, size, size);

  // Soft Edwardian park lawn mowing bands
  for (let x = 0; x < size; x += 32) {
    ctx.fillStyle = (x / 32) % 2 === 0 ? 'rgba(98, 152, 78, 0.25)' : 'rgba(42, 82, 42, 0.2)';
    ctx.fillRect(x, 0, 32, size);
  }

  // Fine botanical grass & clover speckles
  for (let i = 0; i < 650; i += 1) {
    const x = hash2d(i, 1) * size;
    const y = hash2d(i, 2) * size;
    const tone = hash2d(i, 3);
    ctx.fillStyle = tone > 0.65 ? '#6ba353' : tone > 0.25 ? '#3b6a37' : '#80b564';
    ctx.fillRect(x, y, 3, 5);
  }
  return canvas;
}

function createBuntingCanvas(): HTMLCanvasElement {
  const width = 256;
  const height = 128;
  const [canvas, ctx] = makeCanvas(width, height);
  ctx.clearRect(0, 0, width, height);

  // Dark twine rope along top
  ctx.strokeStyle = '#1e1824';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.quadraticCurveTo(width / 2, 26, width, 10);
  ctx.stroke();

  // WSPU Purple, Cream, Green alternating triangular pennants
  const colors = ['#6a1b9a', '#faf8f2', '#1b7a43'];
  const count = 6;
  const span = width / count;
  for (let i = 0; i < count; i += 1) {
    const x0 = i * span + 3;
    const x1 = (i + 1) * span - 3;
    const xm = (x0 + x1) / 2;
    const topY = 12 + Math.sin(((i + 0.5) / count) * Math.PI) * 10;

    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.moveTo(x0, topY);
    ctx.lineTo(x1, topY);
    ctx.lineTo(xm, topY + 78);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#141019';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  return canvas;
}

function createPosterFallbackCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(512, 768);
  ctx.fillStyle = '#f5ecd7';
  ctx.fillRect(0, 0, 512, 768);

  // Outer borders
  ctx.strokeStyle = '#141019';
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, 484, 740);
  ctx.strokeStyle = '#1b7a43';
  ctx.lineWidth = 8;
  ctx.strokeRect(28, 28, 456, 712);

  // Purple header
  ctx.fillStyle = '#6a1b9a';
  ctx.fillRect(36, 36, 440, 172);
  ctx.fillStyle = '#faf8f2';
  ctx.font = 'bold 74px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('VOTES', 256, 118);
  ctx.fillStyle = '#f8cc74';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText('FOR WOMEN', 256, 180);

  // Emblem center
  ctx.fillStyle = '#e89d3c';
  ctx.beginPath();
  ctx.arc(256, 390, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#141019';
  ctx.lineWidth = 6;
  ctx.stroke();

  // WSPU flag stripes inside center
  ctx.fillStyle = '#6a1b9a';
  ctx.fillRect(160, 330, 192, 40);
  ctx.fillStyle = '#faf8f2';
  ctx.fillRect(160, 370, 192, 40);
  ctx.fillStyle = '#1b7a43';
  ctx.fillRect(160, 410, 192, 40);
  ctx.strokeRect(160, 330, 192, 120);

  // Green bottom ribbon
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

function createFlagstonePavementCanvas(): HTMLCanvasElement {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  // Warm Edinburgh ashlar flagstone mortar base
  ctx.fillStyle = '#8b7e6b';
  ctx.fillRect(0, 0, size, size);

  const rows = 4;
  const cols = 2;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const h = hash2d(c + 53, r + 31);
      const x = c * colW + offset + 1.5;
      const y = r * rowH + 1.5;
      const w = colW - 3;
      const bh = rowH - 3;

      const base = Math.round(176 + h * 26);
      const warm = Math.round(base * 0.93);
      const cool = Math.round(base * 0.8);
      ctx.fillStyle = `rgb(${base}, ${warm}, ${cool})`;
      ctx.fillRect(x, y, w, bh);

      // Subtle sunlit stone top bevel & weathered edge
      ctx.fillStyle = `rgba(255, 246, 224, ${0.14 + h * 0.08})`;
      ctx.fillRect(x + 1, y + 1, w - 2, 1.5);
      ctx.fillStyle = 'rgba(72, 62, 50, 0.14)';
      ctx.fillRect(x + 1, y + bh - 1.5, w - 2, 1.5);
    }
  }

  // Fine sandstone mineral grain speckles
  for (let i = 0; i < 90; i += 1) {
    const x = hash2d(i, 11) * size;
    const y = hash2d(i, 19) * size;
    ctx.fillStyle = hash2d(i, 23) > 0.5 ? 'rgba(255,250,235,0.12)' : 'rgba(60,52,44,0.12)';
    ctx.fillRect(x, y, 2, 2);
  }
  return canvas;
}

function createChalkSloganCanvas(): HTMLCanvasElement {
  const w = 512;
  const h = 192;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  // Soft dusty chalk underline & border frame
  ctx.strokeStyle = 'rgba(250, 248, 242, 0.85)';
  ctx.lineWidth = 6;
  ctx.setLineDash([14, 6]);
  ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.setLineDash([]);

  // Purple & green chalk accent bars
  ctx.fillStyle = 'rgba(138, 63, 194, 0.78)';
  ctx.fillRect(34, 30, w - 68, 12);
  ctx.fillStyle = 'rgba(34, 150, 82, 0.78)';
  ctx.fillRect(34, h - 42, w - 68, 12);

  // Hand-chalked lettering
  ctx.fillStyle = 'rgba(255, 253, 246, 0.94)';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VOTES FOR WOMEN!', w / 2, 86);

  ctx.fillStyle = 'rgba(244, 212, 126, 0.92)';
  ctx.font = 'bold 24px Georgia, serif';
  ctx.fillText('DEEDS NOT WORDS • 1912', w / 2, 132);
  return canvas;
}

function createNeutralNormalCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(4, 4);
  ctx.fillStyle = 'rgb(128, 128, 255)';
  ctx.fillRect(0, 0, 4, 4);
  return canvas;
}

function createLinearTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(): ProceduralTextureSet {
  const cobblestone = finalizeTexture(createCobblestoneCanvas(), 1, 1, true);
  cobblestone.anisotropy = 4;
  const cobblestoneNormal = createLinearTexture(createNeutralNormalCanvas(), 1, 1);

  const pavement = finalizeTexture(createFlagstonePavementCanvas(), 72, 72, true);
  pavement.anisotropy = 2;
  const pavementNormal = createLinearTexture(createNeutralNormalCanvas(), 72, 72);

  const chalkSlogan = finalizeTexture(createChalkSloganCanvas(), 1, 1, false);

  const tramRail = finalizeTexture(createTramRailCanvas(), 1, 1, true);
  tramRail.anisotropy = 4;
  const tramRailNormal = createLinearTexture(createNeutralNormalCanvas(), 1, 1);

  const sandstone = finalizeTexture(createSandstoneCanvas(), 2, 2, true);
  sandstone.anisotropy = 4;
  const sandstoneNormal = createLinearTexture(createNeutralNormalCanvas(), 2, 2);

  const redBrick = finalizeTexture(createRedBrickCanvas(), 2, 2, true);
  redBrick.anisotropy = 4;
  const redBrickNormal = createLinearTexture(createNeutralNormalCanvas(), 2, 2);

  const shopfront = finalizeTexture(createShopfrontCanvas(), 2, 1, true);
  shopfront.anisotropy = 4;
  const shopfrontNormal = createLinearTexture(createNeutralNormalCanvas(), 2, 1);

  const slateRoof = finalizeTexture(createSlateRoofCanvas(), 2, 2, true);
  slateRoof.anisotropy = 4;
  const slateRoofNormal = createLinearTexture(createNeutralNormalCanvas(), 2, 2);

  const gardenGrass = finalizeTexture(createGardenGrassCanvas(), 6, 6, true);
  gardenGrass.anisotropy = 4;
  const gardenGrassNormal = createLinearTexture(createNeutralNormalCanvas(), 6, 6);

  const bunting = finalizeTexture(createBuntingCanvas(), 4, 1, true);

  // Immediate procedural fallback canvas that upgrades cleanly when ./assets/art/poster_votes.png loads
  const posterCanvas = createPosterFallbackCanvas();
  const posterVotes = finalizeTexture(posterCanvas, 1, 1, false);

  let disposed = false;
  const upgradeTextureFromUrl = (tex: THREE.Texture, url: string) => {
    if (typeof Image === 'undefined') return;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (disposed) return;
      tex.image = img;
      tex.needsUpdate = true;
    };
    img.onerror = () => {
      // Keep procedural fallback silently
    };
    img.src = url;
  };

  // Stream Remastered 3.0 seamless 512px PBR Albedo + Tangent-Space Normal maps
  const pbrPairs: readonly [string, THREE.Texture, THREE.Texture][] = [
    ['cobblestone', cobblestone, cobblestoneNormal],
    ['tram_rail', tramRail, tramRailNormal],
    ['pavement', pavement, pavementNormal],
    ['sandstone', sandstone, sandstoneNormal],
    ['red_brick', redBrick, redBrickNormal],
    ['shopfront', shopfront, shopfrontNormal],
    ['slate_roof', slateRoof, slateRoofNormal],
    ['garden_grass', gardenGrass, gardenGrassNormal],
  ];
  for (const [name, albedoTex, normalTex] of pbrPairs) {
    upgradeTextureFromUrl(albedoTex, `./assets/textures/${name}_albedo.jpg`);
    upgradeTextureFromUrl(normalTex, `./assets/textures/${name}_normal.jpg`);
  }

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
    cobblestone,
    cobblestoneNormal,
    pavement,
    pavementNormal,
    chalkSlogan,
    tramRail,
    tramRailNormal,
    sandstone,
    sandstoneNormal,
    redBrick,
    redBrickNormal,
    shopfront,
    shopfrontNormal,
    slateRoof,
    slateRoofNormal,
    gardenGrass,
    gardenGrassNormal,
    bunting,
    posterVotes,
    dispose() {
      disposed = true;
      cobblestone.dispose();
      cobblestoneNormal.dispose();
      pavement.dispose();
      pavementNormal.dispose();
      chalkSlogan.dispose();
      tramRail.dispose();
      tramRailNormal.dispose();
      sandstone.dispose();
      sandstoneNormal.dispose();
      redBrick.dispose();
      redBrickNormal.dispose();
      shopfront.dispose();
      shopfrontNormal.dispose();
      slateRoof.dispose();
      slateRoofNormal.dispose();
      gardenGrass.dispose();
      gardenGrassNormal.dispose();
      bunting.dispose();
      posterVotes.dispose();
    },
  };
}
