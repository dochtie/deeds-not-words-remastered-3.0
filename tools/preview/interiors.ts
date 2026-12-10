/**
 * Dev-only interior preview: /tools/preview/interiors.html?room=parliament|press_cellar|tea_rooms
 * setView(cam, look) moves the camera.
 */
import * as THREE from 'three';
import { IndoorSceneManager } from '../../src/world/interiors';
import { PaintedTextures } from '../../src/world/paintedTextures';
import type { IndoorSceneId } from '../../src/types/game';

const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 200);
const interiors = new IndoorSceneManager(new PaintedTextures('/assets/textures/'));
scene.add(interiors.root);
const cfg = interiors.enter((params.get('room') ?? 'tea_rooms') as IndoorSceneId);
scene.background = new THREE.Color(cfg.backgroundColor);
function setView(c: number[], l: number[]): void {
  camera.position.set(c[0], c[1], c[2]);
  camera.lookAt(l[0], l[1], l[2]);
}
setView([cfg.spawnPos.x, 3.2, cfg.spawnPos.z + 2.5], [0, 2, -4]);
let frames = 0;
renderer.setAnimationLoop(() => {
  interiors.update(1 / 60);
  renderer.render(scene, camera);
  frames += 1;
});
(window as unknown as Record<string, unknown>).__preview = {
  setView,
  frames: () => frames,
  stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
};
