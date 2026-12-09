import * as THREE from 'three';

/**
 * Cheap "ink" outlines for characters and vehicles (inverted-hull technique).
 *
 * A second copy of a mesh is drawn with back faces only, pushed outwards along a
 * smoothed normal. Where the hull peeks out behind the real mesh it reads as a dark
 * comic-book outline. Instanced outlines share the source mesh's geometry and its
 * instanceMatrix buffer, so they cost one extra draw call and no CPU work per frame.
 * The hull is thickened slightly with distance so far-away outlines stay visible.
 */

const OUTLINE_ATTR = 'aOutlineNormal';
const outlineMaterials = new Map<string, THREE.MeshBasicMaterial>();
const registeredOutlines: THREE.Object3D[] = [];
let outlinesVisible = true;

/** Adds a smoothed "outline normal" attribute (normals averaged over shared positions). */
export function ensureOutlineNormals(geo: THREE.BufferGeometry): void {
  if (geo.getAttribute(OUTLINE_ATTR)) return;
  const pos = geo.getAttribute('position');
  if (!pos) return;
  let normal = geo.getAttribute('normal');
  if (!normal) {
    geo.computeVertexNormals();
    normal = geo.getAttribute('normal');
  }
  const sums = new Map<string, [number, number, number]>();
  const keys: string[] = new Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    const key = `${Math.round(pos.getX(i) * 1000)}|${Math.round(pos.getY(i) * 1000)}|${Math.round(pos.getZ(i) * 1000)}`;
    keys[i] = key;
    const acc = sums.get(key);
    const nx = normal.getX(i);
    const ny = normal.getY(i);
    const nz = normal.getZ(i);
    if (acc) {
      acc[0] += nx;
      acc[1] += ny;
      acc[2] += nz;
    } else {
      sums.set(key, [nx, ny, nz]);
    }
  }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const acc = sums.get(keys[i])!;
    const len = Math.hypot(acc[0], acc[1], acc[2]) || 1;
    out[i * 3] = acc[0] / len;
    out[i * 3 + 1] = acc[1] / len;
    out[i * 3 + 2] = acc[2] / len;
  }
  geo.setAttribute(OUTLINE_ATTR, new THREE.BufferAttribute(out, 3));
}

export function getOutlineMaterial(thickness: number, color = '#1d1622'): THREE.MeshBasicMaterial {
  const key = `${thickness.toFixed(4)}|${color}`;
  const cached = outlineMaterials.get(key);
  if (cached) return cached;
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineThickness = { value: thickness };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 ${OUTLINE_ATTR};
uniform float uOutlineThickness;`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3( position );
{
  #ifdef USE_INSTANCING
    vec4 outlineOrigin = modelViewMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
  #else
    vec4 outlineOrigin = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
  #endif
  float outlineDepthBoost = clamp( -outlineOrigin.z * 0.035, 1.0, 3.2 );
  transformed += ${OUTLINE_ATTR} * uOutlineThickness * outlineDepthBoost;
}`,
      );
  };
  mat.customProgramCacheKey = () => `ink_outline_${key}`;
  outlineMaterials.set(key, mat);
  return mat;
}

/** Creates an outline hull that mirrors an InstancedMesh (same geometry + instance matrices). */
export function attachInstancedOutline(
  source: THREE.InstancedMesh,
  thickness: number,
  color?: string,
): THREE.InstancedMesh {
  ensureOutlineNormals(source.geometry);
  const outline = new THREE.InstancedMesh(source.geometry, getOutlineMaterial(thickness, color), source.count);
  outline.instanceMatrix = source.instanceMatrix;
  outline.count = source.count;
  outline.frustumCulled = source.frustumCulled;
  outline.name = `${source.name || 'mesh'}_outline`;
  outline.renderOrder = source.renderOrder;
  outline.userData.outlineSource = source;
  outline.visible = outlinesVisible && source.visible;
  source.parent?.add(outline);
  registeredOutlines.push(outline);
  return outline;
}

/** Updates any registered instanced outline hull when its source InstancedMesh swaps geometry. */
export function updateInstancedOutlineGeometry(
  source: THREE.InstancedMesh,
  newGeometry: THREE.BufferGeometry,
): void {
  ensureOutlineNormals(newGeometry);
  for (let i = 0; i < registeredOutlines.length; i += 1) {
    const o = registeredOutlines[i];
    if ((o as THREE.InstancedMesh).isInstancedMesh && o.userData.outlineSource === source) {
      (o as THREE.InstancedMesh).geometry = newGeometry;
    }
  }
}

/** Adds outline hull children to every mesh in a group (player avatar, delivery vans). */
export function attachGroupOutlines(
  group: THREE.Object3D,
  thickness: number,
  filter?: (mesh: THREE.Mesh) => boolean,
): void {
  const targets: THREE.Mesh[] = [];
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if (mesh.userData.isOutline) return;
    if (filter && !filter(mesh)) return;
    targets.push(mesh);
  });
  for (const mesh of targets) {
    ensureOutlineNormals(mesh.geometry);
    const hull = new THREE.Mesh(mesh.geometry, getOutlineMaterial(thickness));
    hull.userData.isOutline = true;
    hull.userData.outlineSource = mesh;
    hull.name = `${mesh.name || 'mesh'}_outline`;
    hull.visible = outlinesVisible;
    mesh.add(hull);
    registeredOutlines.push(hull);
  }
}

/** Turns every registered outline on or off (Smooth graphics mode switches them off). */
export function setOutlinesEnabled(enabled: boolean): void {
  outlinesVisible = enabled;
  syncOutlineVisibility();
}

export function areOutlinesEnabled(): boolean {
  return outlinesVisible;
}

/** Keeps instanced outline visibility & instance counts in step with their source meshes. */
export function syncOutlineVisibility(): void {
  for (let i = 0; i < registeredOutlines.length; i += 1) {
    const o = registeredOutlines[i];
    const src = o.userData.outlineSource as THREE.Object3D | undefined;
    if ((o as THREE.InstancedMesh).isInstancedMesh && src) {
      const inst = o as THREE.InstancedMesh;
      const srcInst = src as THREE.InstancedMesh;
      inst.count = srcInst.count;
      inst.visible = outlinesVisible && src.visible;
    } else {
      o.visible = outlinesVisible;
    }
  }
}
