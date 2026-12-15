import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { flattenModel } from './landmarkModels';

function countMeshes(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) n += 1;
  });
  return n;
}

describe('flattenModel', () => {
  it('merges many untextured parts into one vertex-coloured mesh and keeps their size', () => {
    const root = new THREE.Group();
    const colours = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00];
    colours.forEach((c, i) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0 }),
      );
      mesh.position.x = i * 2;
      root.add(mesh);
    });
    const before = new THREE.Box3().setFromObject(root);
    const flat = flattenModel(root);
    expect(countMeshes(flat)).toBe(1);
    const after = new THREE.Box3().setFromObject(flat);
    expect(after.min.distanceTo(before.min)).toBeLessThan(1e-6);
    expect(after.max.distanceTo(before.max)).toBeLessThan(1e-6);
    const mesh = flat.children[0] as THREE.Mesh;
    expect((mesh.material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
    expect(mesh.geometry.getAttribute('color')).toBeDefined();
  });

  it('keeps glass and other transparent parts in their own mesh', () => {
    const root = new THREE.Group();
    const body = new THREE.MeshStandardMaterial({ color: 0x333333 });
    const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 });
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), body));
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), body));
    root.add(new THREE.Mesh(new THREE.PlaneGeometry(), glass));
    root.add(new THREE.Mesh(new THREE.PlaneGeometry(), glass));
    const flat = flattenModel(root);
    expect(countMeshes(flat)).toBe(2);
    const mats = flat.children.map((c) => (c as THREE.Mesh).material as THREE.Material);
    expect(mats).toContain(glass);
  });

  it('flips the winding of mirrored parts so they do not render inside-out', () => {
    const root = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    const a = new THREE.Mesh(new THREE.PlaneGeometry(), mat);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(), mat);
    b.scale.x = -1;
    root.add(a, b);
    const flat = flattenModel(root);
    const geo = (flat.children[0] as THREE.Mesh).geometry;
    const idx = geo.index!.array;
    const pos = geo.getAttribute('position');
    const normalOf = (t: number): THREE.Vector3 => {
      const [p0, p1, p2] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, idx[t * 3 + k]));
      return p1.sub(p0).cross(p2.sub(p0)).normalize();
    };
    // Plane faces +Z; the mirrored copy must still face +Z after merging
    expect(normalOf(0).z).toBeGreaterThan(0.9);
    expect(normalOf(2).z).toBeGreaterThan(0.9);
  });
});
