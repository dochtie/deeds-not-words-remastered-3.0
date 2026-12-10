/**
 * Dev-only vehicle lineup in the city: tram, tourers in each paint, motor cab, press van,
 * bicycle and Black Maria, with their spoked wheels at the game's wheel mounts.
 *   /tools/preview/vehicles.html?cam=x,y,z&look=x,y,z&at=x,y,z
 */
import * as THREE from 'three';
import { CITY_LAYOUT } from '../../src/world/cityData';
import { buildEdwardianCity } from '../../src/world/cityBuilder';
import { createProceduralTextures } from '../../src/world/textures';
import { PaintedTextures } from '../../src/world/paintedTextures';
import { attachInstancedOutline } from '../../src/world/outline';
import {
  buildBicycleGeometry,
  buildBlackMariaGeometry,
  buildDeliveryVanGeometry,
  buildMotorCabGeometry,
  buildTourerGeometry,
  buildTramGeometry,
  createSpokedWheelGeometry,
  createVehicleMaterial,
} from '../../src/world/entities/vehicleModels';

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
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.3, 700);
const city = buildEdwardianCity(CITY_LAYOUT, createProceduralTextures(), new PaintedTextures('/assets/textures/'));
scene.add(city.root);
city.setAtmosphere('golden_hour', scene);

const mat = createVehicleMaterial();
type Mount = [number, number, number, number, number];
const CAR: Mount[] = [[0.92, 0.42, 1.28, 0.68, 1.12], [-0.92, 0.42, 1.28, 0.68, 1.12], [0.92, 0.42, -1.18, 0.68, 1.12], [-0.92, 0.42, -1.18, 0.68, 1.12]];
const VAN: Mount[] = [[1.02, 0.44, 1.48, 0.78, 1.16], [-1.02, 0.44, 1.48, 0.78, 1.16], [1.02, 0.44, -1.42, 0.78, 1.16], [-1.02, 0.44, -1.42, 0.78, 1.16]];
const TRAM: Mount[] = [[1.05, 0.36, 2.35, 0.6, 0.95], [-1.05, 0.36, 2.35, 0.6, 0.95], [1.05, 0.36, -2.35, 0.6, 0.95], [-1.05, 0.36, -2.35, 0.6, 0.95]];
const BIKE: Mount[] = [[0, 0.38, 0.62, 0.25, 1], [0, 0.38, -0.6, 0.25, 1]];

const origin = vec(params.get('at'), [-70, 0, -206]);
const lineup: { geo: THREE.BufferGeometry; x: number; tint?: number; wheels: Mount[] }[] = [
  { geo: buildTramGeometry(), x: 0, wheels: TRAM },
  { geo: buildTourerGeometry(), x: 4.2, tint: 0x2f7a4a, wheels: CAR },
  { geo: buildTourerGeometry(), x: 7.0, tint: 0x8a2434, wheels: CAR },
  { geo: buildMotorCabGeometry(), x: 9.8, tint: 0x2c3a5a, wheels: CAR },
  { geo: buildMotorCabGeometry(), x: 12.6, tint: 0xe9dcc0, wheels: CAR },
  { geo: buildDeliveryVanGeometry(), x: 15.8, wheels: VAN },
  { geo: buildBicycleGeometry(), x: 18.2, wheels: BIKE },
  { geo: buildBlackMariaGeometry(), x: 21.0, wheels: [] },
];
const heading = Number(params.get('heading') ?? '0.5');
const wheelGeo = createSpokedWheelGeometry();
const wheels = new THREE.InstancedMesh(wheelGeo, mat, 40);
let wi = 0;
const m = new THREE.Matrix4();
const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, heading, 0));
for (const item of lineup) {
  const mesh = new THREE.InstancedMesh(item.geo, mat, 1);
  const pos = new THREE.Vector3(origin.x + item.x, 0, origin.z);
  m.compose(pos, q, new THREE.Vector3(1, 1, 1));
  mesh.setMatrixAt(0, m);
  if (item.tint !== undefined) mesh.setColorAt(0, new THREE.Color(item.tint));
  scene.add(mesh);
  attachInstancedOutline(mesh, 0.04);
  for (const [lx, ly, lz, sx, s] of item.wheels) {
    const local = new THREE.Vector3(lx, ly, lz).applyQuaternion(q).add(pos);
    const wq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, heading, 0, 'YXZ'));
    m.compose(local, wq, new THREE.Vector3(sx, s, s));
    wheels.setMatrixAt(wi++, m);
  }
}
wheels.count = wi;
scene.add(wheels);

const cam0 = vec(params.get('cam'), [origin.x + 10.5, 4.5, origin.z + 17]);
const look0 = vec(params.get('look'), [origin.x + 10.5, 1.2, origin.z]);
function setView(c: number[], l: number[]): void {
  camera.position.set(c[0], c[1], c[2]);
  camera.lookAt(l[0], l[1], l[2]);
  city.followCamera(camera.position);
}
setView(cam0.toArray(), look0.toArray());
let frames = 0;
renderer.setAnimationLoop(() => {
  city.update(1 / 60);
  renderer.render(scene, camera);
  frames += 1;
});
(window as unknown as Record<string, unknown>).__preview = {
  setView,
  frames: () => frames,
  stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, verts: [...lineup.map((l) => l.geo.getAttribute('position').count), wheelGeo.getAttribute('position').count] }),
};
