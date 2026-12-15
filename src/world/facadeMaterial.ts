import * as THREE from 'three';
import { PAINTED_SPECS, PaintedTextures, paintedTileSize, type PaintedName } from './paintedTextures';

/**
 * Physically-based facade and world-planar roof shaders built on
 * `MeshStandardMaterial` while preserving the exact `FacadeStyle` / `aFacade`
 * API used by `cityBuilder.ts`.
 *
 * Every Edwardian terrace, shopfront, and slate/copper roof receives:
 * - World-metre UV projection (zero stretching across any building dimensions)
 * - Smart per-pixel PBR material response: dark glass window panes get
 *   `roughness ~0.12` & crisp sky/sun reflections from `scene.environment`,
 *   painted shopfront woodwork gets satin sheen (`0.42`), while sandstone &
 *   brick stay tactile matte masonry (`0.84`)
 * - Procedural screen-space micro-relief (`dFdx`/`dFdy` height perturbation)
 *   so ashlar mortar, brick courses, and slate laps catch golden-hour light!
 */

/** `aFacade.y` value meaning: run the upper facade straight down to the pavement (no ground band). */
export const FACADE_NONE = -1;
/** `aFacade.y` value meaning: alternate ground-floor shopfronts across bays on wide blocks. */
export const FACADE_CYCLE = -2;

export interface FacadeStyle {
  /** Upper-storey facade textures (up to 2). Selected per house by `aFacade.x`. */
  facades: readonly PaintedName[];
  /** Ground-floor band textures (0..3). Selected by `aFacade.y` (or FACADE_NONE / FACADE_CYCLE). */
  bands: readonly PaintedName[];
  /** Plain wall/roof fallback texture for top caps. */
  plain: PaintedName;
  storeyH: number;
  bandH: number;
}

/**
 * Re-projects world-metre UVs onto a horizontal ground plane geometry (after
 * `rotateX(-Math.PI / 2)`) using the texture's real-world tile size.
 */
export function setGroundUVs(geo: THREE.BufferGeometry, name: PaintedName): void {
  const [tw, th] = paintedTileSize(name);
  const pos = geo.getAttribute('position');
  let uv = geo.getAttribute('uv');
  if (!uv) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    geo.setAttribute('uv', uv);
  }
  for (let i = 0; i < pos.count; i += 1) {
    uv.setXY(i, pos.getX(i) / tw, -pos.getZ(i) / th);
  }
  uv.needsUpdate = true;
}

export function createFacadeMaterial(
  painted: PaintedTextures,
  style: FacadeStyle,
): THREE.MeshStandardMaterial {
  const upper0Name = style.facades[0] ?? style.plain;
  const upper1Name = style.facades[1] ?? upper0Name;
  const band0Name = style.bands[0] ?? style.plain;
  const band1Name = style.bands[1] ?? band0Name;
  const band2Name = style.bands[2] ?? band0Name;
  const hasShop = style.bands.some((b) => b.startsWith('shopfront_'));

  const [uTileW, uTileH] = paintedTileSize(upper0Name);
  const [bTileW] = paintedTileSize(band0Name);
  const [pTileW] = paintedTileSize(style.plain);

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.95,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uUpper0 = { value: painted.get(upper0Name) };
    shader.uniforms.uUpper1 = { value: painted.get(upper1Name) };
    shader.uniforms.uBand0 = { value: painted.get(band0Name) };
    shader.uniforms.uBand1 = { value: painted.get(band1Name) };
    shader.uniforms.uBand2 = { value: painted.get(band2Name) };
    shader.uniforms.uPlain = { value: painted.get(style.plain) };
    shader.uniforms.uBandH = { value: style.bandH };
    shader.uniforms.uUpperTile = { value: new THREE.Vector2(uTileW, style.storeyH || uTileH) };
    shader.uniforms.uBandTileW = { value: bTileW };
    shader.uniforms.uPlainTileW = { value: pTileW };
    shader.uniforms.uBandCount = { value: style.bands.length };
    shader.uniforms.uHasShop = { value: hasShop ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aFacade;
        varying vec3 vFLocal;
        varying vec3 vFScale;
        varying vec3 vFNorm;
        varying vec2 vFChoice;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFLocal = position;
        vFNorm = normal;
        vFChoice = aFacade;
        #ifdef USE_INSTANCING
          vFScale = vec3(
            length(instanceMatrix[0].xyz),
            length(instanceMatrix[1].xyz),
            length(instanceMatrix[2].xyz)
          );
        #else
          vFScale = vec3(
            length(modelMatrix[0].xyz),
            length(modelMatrix[1].xyz),
            length(modelMatrix[2].xyz)
          );
        #endif`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uUpper0;
        uniform sampler2D uUpper1;
        uniform sampler2D uBand0;
        uniform sampler2D uBand1;
        uniform sampler2D uBand2;
        uniform sampler2D uPlain;
        uniform float uBandH;
        uniform vec2 uUpperTile;
        uniform float uBandTileW;
        uniform float uPlainTileW;
        uniform float uBandCount;
        uniform float uHasShop;
        varying vec3 vFLocal;
        varying vec3 vFScale;
        varying vec3 vFNorm;
        varying vec2 vFChoice;
        float vFacLum;
        float vFacGlass;
        float vFacGround;`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 fn = abs(vFNorm);
        float alongM = fn.x > 0.5
          ? (vFLocal.z + 0.5) * vFScale.z
          : (vFLocal.x + 0.5) * vFScale.x;
        float upM = (vFLocal.y + 0.5) * vFScale.y;

        if (fn.y > 0.5) {
          vec2 capUv = vec2(
            (vFLocal.x + 0.5) * vFScale.x / uPlainTileW,
            (vFLocal.z + 0.5) * vFScale.z / uPlainTileW
          );
          vec4 capTex = texture2D(uPlain, capUv);
          diffuseColor.rgb *= capTex.rgb * 0.78;
          vFacLum = dot(capTex.rgb, vec3(0.299, 0.587, 0.114));
          vFacGlass = 0.0;
          vFacGround = 0.0;
        } else {
          bool useBand = (uBandCount > 0.5) && (uBandH > 0.05) && (vFChoice.y > -1.5) && (vFChoice.y < -0.5 ? false : true) && (upM < uBandH);
          // Explicitly handle FACADE_NONE (-1) vs FACADE_CYCLE (-2)
          bool isNone = abs(vFChoice.y - (-1.0)) < 0.25;
          bool isCycle = abs(vFChoice.y - (-2.0)) < 0.25;
          useBand = (uBandCount > 0.5) && (uBandH > 0.05) && !isNone && (upM < uBandH);

          vec4 texel;
          if (useBand) {
            float bIdx = isCycle
              ? mod(floor(alongM / max(1.0, uBandTileW)), max(1.0, uBandCount))
              : floor(vFChoice.y + 0.5);
            vec2 uvB = vec2(alongM / uBandTileW, clamp(upM / uBandH, 0.01, 0.99));
            if (bIdx < 0.5) texel = texture2D(uBand0, uvB);
            else if (bIdx < 1.5) texel = texture2D(uBand1, uvB);
            else texel = texture2D(uBand2, uvB);
            vFacGround = 1.0;
          } else {
            float baseUp = (!isNone && uBandCount > 0.5) ? max(0.0, upM - uBandH) : upM;
            vec2 uvU = vec2(alongM / uUpperTile.x, baseUp / uUpperTile.y);
            texel = (vFChoice.x > 0.5) ? texture2D(uUpper1, uvU) : texture2D(uUpper0, uvU);
            vFacGround = 0.0;
          }

          // Grounded subtle street-level AO + sunlit upper-storey lift
          float streetAo = mix(0.84, 1.0, smoothstep(0.0, 2.0, upM));
          float upperLift = mix(0.98, 1.05, smoothstep(4.0, max(8.0, vFScale.y), upM));
          diffuseColor.rgb *= texel.rgb * streetAo * upperLift;

          // Detect recessed window glass panes (dark & cooler-chroma texels) for crisp sky reflections
          float lum = dot(texel.rgb, vec3(0.299, 0.587, 0.114));
          float coolness = clamp((texel.b - texel.r) * 2.5 + 0.45, 0.0, 1.0);
          vFacLum = lum;
          vFacGlass = smoothstep(0.32, 0.14, lum) * smoothness_step_helper(coolness);
        }`,
      )
      .replace(
        '#include <common>',
        `#include <common>
        float smoothness_step_helper(float c) { return smoothstep(0.15, 0.65, c); }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float stoneR = mix(0.88, 0.78, smoothstep(0.25, 0.78, vFacLum));
        float shopR = mix(stoneR, 0.42, vFacGround * uHasShop);
        roughnessFactor = mix(shopR, 0.12, vFacGlass);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(0.03 + vFacGround * uHasShop * 0.06, 0.24, vFacGlass);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float bumpAmt = mix(0.42, 0.03, vFacGlass);
        vec3 dPX = dFdx(vViewPosition);
        vec3 dPY = dFdy(vViewPosition);
        float dLX = dFdx(vFacLum);
        float dLY = dFdy(vFacLum);
        vec3 grad = normalize(cross(dPY, normal)) * dLX + normalize(cross(normal, dPX)) * dLY;
        float gLen = length(grad);
        if (gLen > 0.0001 && gLen < 20.0) {
          normal = normalize(normal - grad * (bumpAmt / max(1.0, gLen)));
        }`,
      );
  };

  mat.customProgramCacheKey = () =>
    `dnw-facade-pbr-v3-${upper0Name}-${upper1Name}-${band0Name}-${style.bands.length}`;
  return mat;
}

/**
 * World-space PBR material for pitched slate roofs, verdigris copper spires,
 * stone trim, and landmark masonry. Tiles seamlessly in world metres with
 * calibrated roughness, metalness, and micro-relief normals.
 */
export function createWorldPlanarMaterial(
  painted: PaintedTextures,
  name: PaintedName,
  tint: THREE.ColorRepresentation = 0xffffff,
  side: THREE.Side = THREE.FrontSide,
): THREE.MeshStandardMaterial {
  const tex = painted.get(name);
  const spec = PAINTED_SPECS[name];
  const [tileW, tileH] = spec.tileM;

  const mat = new THREE.MeshStandardMaterial({
    color: tint,
    side,
    roughness: spec.roughness,
    metalness: spec.metalness,
    envMapIntensity: name === 'copper_roof' ? 1.3 : 0.92,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPlanarMap = { value: tex };
    shader.uniforms.uTileSize = { value: new THREE.Vector2(tileW, tileH) };
    shader.uniforms.uBaseRough = { value: spec.roughness };
    shader.uniforms.uRoughSpread = { value: spec.roughnessSpread };
    shader.uniforms.uBumpStrength = { value: Math.min(0.55, spec.normalStrength * 0.2) };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWpPos;
        varying vec3 vWpNorm;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        vWpPos = wp.xyz;
        vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wn = mat3(instanceMatrix) * wn;
        #endif
        vWpNorm = normalize(mat3(modelMatrix) * wn);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uPlanarMap;
        uniform vec2 uTileSize;
        uniform float uBaseRough;
        uniform float uRoughSpread;
        uniform float uBumpStrength;
        varying vec3 vWpPos;
        varying vec3 vWpNorm;
        float vPlanarLum;`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 an = abs(vWpNorm);
        vec2 puv;
        if (an.y >= an.x && an.y >= an.z) {
          puv = vec2(vWpPos.x / uTileSize.x, vWpPos.z / uTileSize.y);
        } else if (an.x >= an.z) {
          puv = vec2(vWpPos.z / uTileSize.x, vWpPos.y / uTileSize.y);
        } else {
          puv = vec2(vWpPos.x / uTileSize.x, vWpPos.y / uTileSize.y);
        }
        vec4 pTex = texture2D(uPlanarMap, puv);
        diffuseColor.rgb *= pTex.rgb;
        vPlanarLum = dot(pTex.rgb, vec3(0.299, 0.587, 0.114));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(uBaseRough + (0.5 - vPlanarLum) * uRoughSpread, 0.18, 0.96);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec3 dPX = dFdx(vViewPosition);
        vec3 dPY = dFdy(vViewPosition);
        float dLX = dFdx(vPlanarLum);
        float dLY = dFdy(vPlanarLum);
        vec3 pGrad = normalize(cross(dPY, normal)) * dLX + normalize(cross(normal, dPX)) * dLY;
        float pLen = length(pGrad);
        if (pLen > 0.0001 && pLen < 20.0) {
          normal = normalize(normal - pGrad * (uBumpStrength / max(1.0, pLen)));
        }`,
      );
  };

  mat.customProgramCacheKey = () => `dnw-planar-pbr-v3-${name}`;
  return mat;
}
