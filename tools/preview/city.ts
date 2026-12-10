/**
 * Dev-only city preview for reviewing the remaster's look: builds just the
 * city (no game, no UI) and places the camera from the URL.
 *   /tools/preview/city.html?cam=x,y,z&look=x,y,z&mode=golden_hour|twilight
 * window.__preview.setView(cam, look) moves it; window.__preview.stats() gives
 * draw calls, triangles and texture memory once a frame has rendered.
 */
import * as THREE from 'three';
import { CITY_LAYOUT } from '../../src/world/cityData';
import { buildEdwardianCity, type AtmosphereMode } from '../../src/world/cityBuilder';
import { createProceduralTextures } from '../../src/world/textures';
import { PaintedTextures } from '../../src/world/paintedTextures';

const params = new URLSearchParams(location.search);
const vec = (s: string | null, d: [number, number, number]) => {
  const v = (s ?? '').split(',').map(Number);
  return v.length === 3 && v.every(Number.isFinite) ? new THREE.Vector3(...v) : new THREE.Vector3(...d);
};

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#ead3ad', 90, 320);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 700);
const painted = new PaintedTextures('/assets/textures/');
const city = buildEdwardianCity(CITY_LAYOUT, createProceduralTextures(), painted);
scene.add(city.root);
city.setAtmosphere((params.get('mode') as AtmosphereMode) ?? 'golden_hour', scene);

function setView(cam: number[], look: number[]): void {
  camera.position.set(cam[0], cam[1], cam[2]);
  camera.lookAt(look[0], look[1], look[2]);
  city.followCamera(camera.position);
  const info = document.getElementById('info');
  if (info) info.textContent = `cam ${cam.join(',')} look ${look.join(',')}`;
}
const c0 = vec(params.get('cam'), [-200, 2, -190]);
const l0 = vec(params.get('look'), [-200, 8, -240]);
setView(c0.toArray(), l0.toArray());

let frames = 0;
renderer.setAnimationLoop(() => {
  city.update(1 / 60);
  renderer.render(scene, camera);
  frames += 1;
});

(window as unknown as Record<string, unknown>).__preview = {
  setView,
  frames: () => frames,
  stats: () => ({
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    textures: renderer.info.memory.textures,
    paintedMB: +(painted.estimatedBytes() / 1048576).toFixed(1),
  }),
};
