import * as THREE from 'three';
import { paintedTileSize, type PaintedName, type PaintedTextures } from './paintedTextures';

/**
 * Painted building fronts on the city's instanced unit boxes.
 *
 * Each building is one box scaled to its footprint and height. Instead of one
 * picture stretched over the whole box, the shader lays painted bays across
 * every wall at their true size: a ground-floor band (doors, shopfronts) and
 * upper storeys of window bays above it. Bay and storey counts are rounded to
 * whole numbers per wall, so no window is ever cut at a corner or the roofline.
 *
 * Per building (instance attribute aFacade):
 *   x: which upper-storey bay texture (0 or 1)
 *   y: ground floor: 0..2 one band texture, 3 cycle the bands bay by bay
 *      (a row of different shops), -1 none (window bays down to the ground)
 */

export interface FacadeStyle {
  /** Upper-storey window bays: one or two */
  facades: [PaintedName] | [PaintedName, PaintedName];
  /** Ground-floor bays: up to three */
  bands: PaintedName[];
  /** Plain material for the tops of the boxes */
  plain: PaintedName;
  /** Storey height in metres (bay width follows from the texture's shape) */
  storeyH: number;
  /** Ground-floor height in metres */
  bandH: number;
}

export const FACADE_NONE = -1;
export const FACADE_CYCLE = 3;

const aspect = (name: PaintedName): number => {
  const [w, h] = paintedTileSize(name);
  return w / h;
};

export function createFacadeMaterial(painted: PaintedTextures, style: FacadeStyle): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const f0 = style.facades[0];
  const f1 = style.facades[1] ?? f0;
  const bands = style.bands.length ? style.bands : [f0];
  const b0 = bands[0];
  const b1 = bands[1] ?? b0;
  const b2 = bands[2] ?? b1;
  const plainSize = paintedTileSize(style.plain);
  const uniforms = {
    uFacade0: { value: painted.get(f0) },
    uFacade1: { value: painted.get(f1) },
    uBand0: { value: painted.get(b0) },
    uBand1: { value: painted.get(b1) },
    uBand2: { value: painted.get(b2) },
    uPlain: { value: painted.get(style.plain) },
    uFacadeAspect: { value: new THREE.Vector2(aspect(f0), aspect(f1)) },
    uBandAspect: { value: new THREE.Vector3(aspect(b0), aspect(b1), aspect(b2)) },
    uBandCount: { value: Math.max(1, style.bands.length) },
    uPlainSize: { value: new THREE.Vector2(plainSize[0], plainSize[1]) },
    uStoreyH: { value: style.storeyH },
    uBandH: { value: style.bandH },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 aFacade;
varying vec3 vFObj;
varying vec3 vFNormal;
varying vec3 vFScale;
varying vec2 vFVar;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vFObj = position;
vFNormal = normal;
vFVar = aFacade;
#ifdef USE_INSTANCING
vFScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
#else
vFScale = vec3(1.0);
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uFacade0;
uniform sampler2D uFacade1;
uniform sampler2D uBand0;
uniform sampler2D uBand1;
uniform sampler2D uBand2;
uniform sampler2D uPlain;
uniform vec2 uFacadeAspect;
uniform vec3 uBandAspect;
uniform float uBandCount;
uniform vec2 uPlainSize;
uniform float uStoreyH;
uniform float uBandH;
varying vec3 vFObj;
varying vec3 vFNormal;
varying vec3 vFScale;
varying vec2 vFVar;`,
      )
      .replace(
        '#include <map_fragment>',
        `{
  vec3 an = abs(vFNormal);
  bool xFace = an.x > an.z;
  // Distance along the wall, left to right as seen from outside
  float side = xFace ? sign(vFNormal.x) : sign(vFNormal.z);
  float u01 = (xFace ? -side * vFObj.z : side * vFObj.x) + 0.5;
  float W = xFace ? vFScale.z : vFScale.x;
  float H = vFScale.y;
  float y = (vFObj.y + 0.5) * H;

  bool hasBand = vFVar.y > -0.5;
  float bandH = hasBand ? min(uBandH, H * 0.5) : 0.0;
  // Ground floor: whole bands across the wall
  float bi = vFVar.y > 2.5 ? -1.0 : clamp(vFVar.y, 0.0, 2.0);
  float bandAspect = bi < -0.5 ? (uBandAspect.x + uBandAspect.y + uBandAspect.z) / 3.0
                   : (bi < 0.5 ? uBandAspect.x : (bi < 1.5 ? uBandAspect.y : uBandAspect.z));
  float nb = max(1.0, floor(W / (uBandH * bandAspect) + 0.5));
  vec2 uvB = vec2(u01 * nb, y / max(bandH, 0.01));
  if (bi < -0.5) bi = mod(floor(uvB.x) + floor(vFScale.x * 0.37 + vFScale.z * 0.61), uBandCount);
  // Upper storeys: whole window bays and whole storeys
  float fi = vFVar.x;
  float bayW = uStoreyH * (fi < 0.5 ? uFacadeAspect.x : uFacadeAspect.y);
  float upperH = max(H - bandH, 0.01);
  float nf = max(1.0, floor(W / bayW + 0.5));
  float storeys = max(1.0, floor(upperH / uStoreyH + 0.5));
  vec2 uvF = vec2(u01 * nf, (y - bandH) / upperH * storeys);
  // Tops of the boxes (mostly under roofs): plain material in world metres
  vec2 uvP = vFObj.xz * vFScale.xz / uPlainSize;

  vec2 dBx = dFdx(uvB), dBy = dFdy(uvB);
  vec2 dFx = dFdx(uvF), dFy = dFdy(uvF);
  vec2 dPx = dFdx(uvP), dPy = dFdy(uvP);
  vec4 painted;
  if (an.y > 0.5) {
    painted = textureGrad(uPlain, uvP, dPx, dPy);
  } else if (y < bandH) {
    if (bi < 0.5) painted = textureGrad(uBand0, uvB, dBx, dBy);
    else if (bi < 1.5) painted = textureGrad(uBand1, uvB, dBx, dBy);
    else painted = textureGrad(uBand2, uvB, dBx, dBy);
  } else {
    if (fi < 0.5) painted = textureGrad(uFacade0, uvF, dFx, dFy);
    else painted = textureGrad(uFacade1, uvF, dFx, dFy);
  }
  diffuseColor *= painted;
}`,
      );
  };
  // Distinct cache key: the injected code differs from a plain Lambert material
  mat.customProgramCacheKey = () => 'painted-facade';
  return mat;
}

/**
 * Painted surface mapped by world position on each flat face, at the
 * texture's true size: rows run level and the picture runs down each slope.
 * For roofs and spires, whose own UVs stretch one picture over a whole roof.
 */
export function createWorldPlanarMaterial(
  painted: PaintedTextures,
  name: PaintedName,
  color: THREE.ColorRepresentation = '#ffffff',
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color });
  const size = paintedTileSize(name);
  const uniforms = {
    uPlanar: { value: painted.get(name) },
    uPlanarSize: { value: new THREE.Vector2(size[0], size[1]) },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPWorld;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  vec4 pw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  pw = instanceMatrix * pw;
#endif
  vPWorld = (modelMatrix * pw).xyz;
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uPlanar;
uniform vec2 uPlanarSize;
varying vec3 vPWorld;`,
      )
      .replace(
        '#include <map_fragment>',
        `{
  vec3 dx = dFdx(vPWorld), dy = dFdy(vPWorld);
  vec3 n = normalize(cross(dx, dy));
  if (n.y < -0.5) n = -n;
  // Level direction running rightwards as the face is seen from outside, and
  // the in-face direction up the slope, so the picture is upright, not mirrored
  vec3 t = length(n.xz) > 0.02 ? normalize(vec3(n.z, 0.0, -n.x)) : vec3(1.0, 0.0, 0.0);
  vec3 b = cross(n, t);
  vec2 uv = vec2(dot(vPWorld, t), dot(vPWorld, b)) / uPlanarSize;
  vec2 gx = vec2(dot(dx, t), dot(dx, b)) / uPlanarSize;
  vec2 gy = vec2(dot(dy, t), dot(dy, b)) / uPlanarSize;
  diffuseColor *= textureGrad(uPlanar, uv, gx, gy);
}`,
      );
  };
  mat.customProgramCacheKey = () => `painted-planar`;
  return mat;
}

/**
 * Scale a flat (y-up) geometry's UVs to world metres for a painted texture,
 * from its vertex positions, so it tiles at true size whatever its extent.
 */
export function setGroundUVs(geo: THREE.BufferGeometry, name: PaintedName): void {
  const [w, h] = paintedTileSize(name);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i += 1) {
    uv.setXY(i, pos.getX(i) / w, -pos.getZ(i) / h);
  }
  uv.needsUpdate = true;
}
