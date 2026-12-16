/**
 * Dev-only character lineup in the city: named mission givers, every player outfit, a spread
 * of citizens, constables, Inspector MacLeod and marchers, standing on Princes Parade.
 *   /tools/preview/characters.html?anim=walk|idle|cheer&t=seconds&cam=x,y,z&look=x,y,z
 * t freezes the animation clock (for repeatable screenshots and software-WebGL rendering).
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CITY_LAYOUT } from '../../src/world/cityData';
import { buildEdwardianCity } from '../../src/world/cityBuilder';
import { createProceduralTextures } from '../../src/world/textures';
import { PaintedTextures } from '../../src/world/paintedTextures';
import { CharacterCrowd, type CharacterLook } from '../../src/world/entities/storybookCharacter';
import {
  citizenLook,
  constableLook,
  MACLEOD_LOOK,
  MAIN_CHARACTER_LOOKS,
  marcherLook,
  playerLook,
  withSash,
} from '../../src/world/entities/characterLooks';
import type { OutfitStyle, SashColor } from '../../src/types/game';

const params = new URLSearchParams(location.search);
const vec = (s: string | null, d: [number, number, number]) => {
  const v = (s ?? '').split(',').map(Number);
  return v.length === 3 && v.every(Number.isFinite) ? new THREE.Vector3(...v) : new THREE.Vector3(...d);
};

const isSoftwareGl = (() => {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
})();

const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#ead3ad', 90, 320);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.3, 700);
const city = buildEdwardianCity(CITY_LAYOUT, createProceduralTextures(), new PaintedTextures('/assets/textures/'));
scene.add(city.root);
city.setAtmosphere('golden_hour', scene);

let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const outfits: OutfitStyle[] = ['coat_hat', 'blouse_boater', 'tweed_cap', 'fishwife_shawl', 'graduate_gown', 'tartan_cloak'];
const sashes: SashColor[] = ['wspu_tricolour', 'suffragist_r_w_g', 'scottish_tartan', 'wfl_green_gold', 'gude_cause_gold', 'wspu_tricolour'];
const looks: CharacterLook[] = [
  MAIN_CHARACTER_LOOKS.pankhurst,
  MAIN_CHARACTER_LOOKS.inglis,
  MAIN_CHARACTER_LOOKS.dunlop,
  MACLEOD_LOOK,
  ...outfits.map((o, i) => playerLook({ outfitStyle: o, sashColor: sashes[i] })),
  ...Array.from({ length: 8 }, () => citizenLook(rand)),
  withSash(citizenLook(rand)),
  constableLook(rand),
  ...Array.from({ length: 4 }, () => marcherLook(rand)),
];

const crowd = new CharacterCrowd(looks.length, { name: 'preview_crowd', outlineThickness: 0.018 });
scene.add(crowd.mesh);
looks.forEach((l, i) => crowd.setLook(i, l));

// Two rows on the pavement in front of the shops
const origin = vec(params.get('at'), [-62, 0, -214]);
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const anim = params.get('anim') ?? 'walk';
const fixedT = params.get('t');
const yawOffset = Number(params.get('yaw') ?? 0);
let t = fixedT !== null ? Number(fixedT) : 0;

function pose(): void {
  crowd.begin();
  looks.forEach((_, i) => {
    const row = i < 12 ? 0 : 1;
    const col = row === 0 ? i : i - 12;
    const x = origin.x + col * 1.1 + row * 0.55;
    const z = origin.z + row * 1.85;
    const ph = t * 7 + i * 0.7;
    const swing = anim === 'walk' ? Math.sin(ph) * 0.5 : 0;
    const bob = anim === 'walk' ? Math.abs(Math.cos(ph)) * 0.04 : 0;
    const heightScale = i === 3 ? 1.07 : i === 19 ? 1.03 : 1;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawOffset + (i % 3 - 1) * 0.14);
    m.compose(new THREE.Vector3(x, bob, z), q, new THREE.Vector3(1, heightScale, 1));
    const cheer = anim === 'cheer';
    crowd.push(
      i,
      m,
      swing,
      -swing,
      cheer ? -2.6 + Math.sin(t * 11 + i) * 0.2 : -swing * 0.85,
      cheer ? -2.6 - Math.sin(t * 11 + i) * 0.2 : swing * 0.85,
      cheer ? 0.15 : 0.04,
      cheer ? -0.15 : -0.04,
      Math.sin(i * 1.3) * 0.14,
    );
  });
  crowd.end();
}

const cam0 = vec(params.get('cam'), [origin.x + 5.5, 1.55, origin.z + 7.2]);
const look0 = vec(params.get('look'), [origin.x + 5.5, 1.05, origin.z + 0.6]);
function setView(c: number[], l: number[]): void {
  camera.position.set(c[0], c[1], c[2]);
  camera.lookAt(l[0], l[1], l[2]);
  city.followCamera(camera.position);
}
setView(cam0.toArray(), look0.toArray());

let frames = 0;
const startTime = performance.now();

function afterSoftwareDraw(cb: () => void): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
  if (!sync) {
    window.setTimeout(cb, 120);
    return;
  }
  gl.flush();
  const poll = () => {
    const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      window.setTimeout(poll, 10);
    } else {
      gl.deleteSync(sync);
      window.setTimeout(cb, 120);
    }
  };
  window.setTimeout(poll, 10);
}

function renderOnce(): void {
  t = fixedT !== null ? Number(fixedT) : (performance.now() - startTime) * 0.001;
  pose();
  city.update(1 / 60);
  renderer.render(scene, camera);
  frames += 1;
}

if (isSoftwareGl && fixedT !== null) {
  // Static preview on software WebGL: render a couple frames so painted textures settle, then stay idle
  renderOnce();
  window.setTimeout(() => renderOnce(), 400);
  window.setTimeout(() => renderOnce(), 1100);
} else {
  const tick = () => {
    renderOnce();
    if (isSoftwareGl) afterSoftwareDraw(tick);
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderOnce();
});

(window as unknown as Record<string, unknown>).__preview = {
  setView: (c: number[], l: number[]) => {
    setView(c, l);
    renderOnce();
  },
  frames: () => frames,
  stats: () => ({
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    verts: crowd.mesh.geometry.getAttribute('position').count,
  }),
};
