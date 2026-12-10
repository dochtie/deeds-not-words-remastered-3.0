import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * The storybook modelling kit shared by vehicles and street furniture: chunky shape helpers
 * and Kit, which merges coloured parts into one vertex-coloured geometry.
 * Space: metres, ground at y = 0, front towards +Z.
 */

export class Kit {
  private readonly parts: THREE.BufferGeometry[] = [];
  private readonly paintFlags: number[] = [];
  /** Per part: [paint, sway, glow] for street furniture (see buildProp). */
  private readonly propFlags: [number, number, number][] = [];
  private readonly color = new THREE.Color();

  /** Add a geometry that already carries its own per-vertex colours. */
  addColored(geo: THREE.BufferGeometry): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'color') g.deleteAttribute(name);
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    this.parts.push(g);
    this.paintFlags.push(0);
    this.propFlags.push([0, 0, 0]);
    return this;
  }

  /**
   * A furniture part with flags: paint (multiplied by the instance colour), sway (how much
   * it moves in the wind, 0..1, for tree crowns and hanging baskets) and glow (lamps: shown
   * at full colour whatever the light).
   */
  prop(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, flags: { paint?: boolean; sway?: number; glow?: boolean }): this {
    this.add(geo, color);
    this.propFlags[this.propFlags.length - 1] = [flags.paint ? 1 : 0, flags.sway ?? 0, flags.glow ? 1 : 0];
    if (flags.paint) this.paintFlags[this.paintFlags.length - 1] = 1;
    return this;
  }

  /** A body panel: its colour is multiplied by the per-instance paint colour. */
  paint(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation): this {
    this.add(geo, color);
    this.paintFlags[this.paintFlags.length - 1] = 1;
    return this;
  }

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    this.color.set(color);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      col[i * 3] = this.color.r;
      col[i * 3 + 1] = this.color.g;
      col[i * 3 + 2] = this.color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    this.paintFlags.push(0);
    this.propFlags.push([0, 0, 0]);
    return this;
  }

  /** Drops parts smaller than `minSize` (bounding-box diagonal, m): for distant versions. */
  dropSmallParts(minSize: number): this {
    const box = new THREE.Box3();
    for (let i = this.parts.length - 1; i >= 0; i -= 1) {
      box.setFromBufferAttribute(this.parts[i].getAttribute('position') as THREE.BufferAttribute);
      if (box.min.distanceTo(box.max) >= minSize) continue;
      this.parts[i].dispose();
      this.parts.splice(i, 1);
      this.paintFlags.splice(i, 1);
      this.propFlags.splice(i, 1);
    }
    return this;
  }

  /** Like build(), for street furniture: always carries aProp = (paint, sway, glow). */
  buildProp(): THREE.BufferGeometry {
    const flags = this.propFlags.slice();
    const counts = this.parts.map((p) => p.getAttribute('position').count);
    const out = this.build();
    out.deleteAttribute('aPaint');
    const total = counts.reduce((a, b) => a + b, 0);
    const prop = new Float32Array(total * 3);
    let o = 0;
    counts.forEach((n, i) => {
      for (let k = 0; k < n; k += 1) prop.set(flags[i], (o + k) * 3);
      o += n;
    });
    out.setAttribute('aProp', new THREE.BufferAttribute(prop, 3));
    return out;
  }

  build(): THREE.BufferGeometry {
    let total = 0;
    for (const p of this.parts) total += p.getAttribute('position').count;
    const pos = new Float32Array(total * 3);
    const nrm = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    const paint = new Float32Array(total);
    let o = 0;
    this.parts.forEach((p, i) => {
      const n = p.getAttribute('position').count;
      pos.set(p.getAttribute('position').array as Float32Array, o * 3);
      nrm.set(p.getAttribute('normal').array as Float32Array, o * 3);
      col.set(p.getAttribute('color').array as Float32Array, o * 3);
      if (this.paintFlags[i]) paint.fill(1, o, o + n);
      o += n;
      p.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (this.paintFlags.some((f) => f)) out.setAttribute('aPaint', new THREE.BufferAttribute(paint, 1));
    out.computeBoundingSphere();
    return out;
  }
}

// ---- Shape helpers -------------------------------------------------------------------------

/**
 * A rounded box. Small trims are plain boxes (the outline already softens them); one
 * rounding segment is a chamfer, which reads as rounded at game distance; only the big
 * body panels pass seg = 2.
 */
export function rbox(w: number, h: number, d: number, r: number, x: number, y: number, z: number, seg = 1): THREE.BufferGeometry {
  if (r < 0.045) return box(w, h, d, x, y, z);
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  g.translate(x, y, z);
  return g;
}

export function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** A cylinder from point a to point b. */
export function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 6): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}

export const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** A cylinder lying along X (axles, lamps pointing forward use lampZ). */
export function drumX(r: number, len: number, x: number, y: number, z: number, seg = 12): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** A cylinder pointing along Z (lamps, horns, radiator caps). */
export function drumZ(r0: number, r1: number, len: number, x: number, y: number, z: number, seg = 12): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r0, r1, len, seg);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

export function ball(r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = 6): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, seg, Math.max(3, Math.round(seg * 0.6)));
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

/**
 * A curved mudguard: a strip of cylinder shell arching over a wheel, opening towards
 * the ground, `width` wide across the car.
 */
export function mudguard(radius: number, width: number, x: number, y: number, z: number, arc = Math.PI * 0.95): THREE.BufferGeometry {
  // Cylinder axis Y -> X after rotateZ; theta centred on PI/2 puts the arc over the top.
  const outer = new THREE.CylinderGeometry(radius, radius, width, 14, 1, true, Math.PI / 2 - arc / 2, arc);
  outer.rotateZ(Math.PI / 2);
  outer.translate(x, y, z);
  // Thickness: a slightly smaller shell facing inwards, so it reads from below too
  const inner = new THREE.CylinderGeometry(radius - 0.04, radius - 0.04, width, 14, 1, true, Math.PI / 2 - arc / 2, arc);
  inner.rotateZ(Math.PI / 2);
  inner.translate(x, y, z);
  flipFaces(inner);
  const merged = new Kit().add(outer, 0xffffff).add(inner, 0xffffff).build();
  merged.deleteAttribute('color');
  return merged;
}

/** Turns an indexed geometry inside out (reverse winding, negate normals). */
export function flipFaces(g: THREE.BufferGeometry): void {
  const idx = g.index;
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, a);
    }
  }
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i += 1) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
}

/** An arched roof: a curved shell along Z, crown at the top, closed at the ends. */
export function archRoof(radius: number, halfAngle: number, length: number, squash: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radius, radius, length, 18, 1, false, -halfAngle, halfAngle * 2);
  g.rotateX(-Math.PI / 2);
  g.scale(1, squash, 1);
  g.translate(0, y, z);
  return g;
}

/** A lamp: brass drum with a glowing lens at the front. */
export function lamp(kit: Kit, x: number, y: number, z: number, r = 0.14, brass = 0xd9a83c, glow = 0xfff0b0): void {
  kit.add(drumZ(r, r * 0.85, r * 1.4, x, y, z), brass);
  kit.add(drumZ(r * 0.8, r * 0.8, 0.03, x, y, z + r * 0.72), glow);
  kit.add(ball(r * 0.45, x, y + r * 0.95, z - r * 0.1), brass);
}


// ---- Baked ink outline ----------------------------------------------------------------------

/**
 * Appends an inverted-hull ink outline to a vertex-coloured, non-indexed geometry: a copy
 * pushed out along smoothed normals with its winding reversed, so only its inside shows
 * behind the model. Baking it in keeps a whole batch of props to one draw call.
 */
export function withInkHull(geo: THREE.BufferGeometry, thickness: number, ink = 0x1d1622): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const n = pos.count;
  const sums = new Map<string, [number, number, number]>();
  const keys: string[] = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const key = `${Math.round(pos.getX(i) * 500)}|${Math.round(pos.getY(i) * 500)}|${Math.round(pos.getZ(i) * 500)}`;
    keys[i] = key;
    const acc = sums.get(key);
    if (acc) {
      acc[0] += nrm.getX(i);
      acc[1] += nrm.getY(i);
      acc[2] += nrm.getZ(i);
    } else sums.set(key, [nrm.getX(i), nrm.getY(i), nrm.getZ(i)]);
  }
  const ic = new THREE.Color(ink);
  const outPos = new Float32Array(n * 6);
  const outNrm = new Float32Array(n * 6);
  const outCol = new Float32Array(n * 6);
  outPos.set(pos.array as Float32Array, 0);
  outNrm.set(nrm.array as Float32Array, 0);
  outCol.set(geo.getAttribute('color').array as Float32Array, 0);
  const extra = Object.keys(geo.attributes).filter((k) => !['position', 'normal', 'color'].includes(k));
  for (let t = 0; t < n; t += 3) {
    for (let c = 0; c < 3; c += 1) {
      // reverse winding: 0, 2, 1
      const src = t + (c === 0 ? 0 : c === 1 ? 2 : 1);
      const dst = n + t + c;
      const acc = sums.get(keys[src])!;
      const len = Math.hypot(acc[0], acc[1], acc[2]) || 1;
      outPos[dst * 3] = pos.getX(src) + (acc[0] / len) * thickness;
      outPos[dst * 3 + 1] = pos.getY(src) + (acc[1] / len) * thickness;
      outPos[dst * 3 + 2] = pos.getZ(src) + (acc[2] / len) * thickness;
      // Face the light so the ink stays an even dark, whichever way it points
      outNrm[dst * 3 + 1] = 1;
      outCol[dst * 3] = ic.r;
      outCol[dst * 3 + 1] = ic.g;
      outCol[dst * 3 + 2] = ic.b;
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(outNrm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
  for (const k of extra) {
    // The hull copies each vertex's extras so it moves with the model (aProp sway), but
    // it is never painted (aPaint, aProp.x) and never glows (aProp.z)
    const a = geo.getAttribute(k);
    const size = a.itemSize;
    const arr = new Float32Array(n * 2 * size);
    arr.set(a.array as Float32Array, 0);
    for (let t = 0; t < n; t += 3) {
      for (let c = 0; c < 3; c += 1) {
        const src = t + (c === 0 ? 0 : c === 1 ? 2 : 1);
        const dst = n + t + c;
        for (let j = 0; j < size; j += 1) arr[dst * size + j] = a.array[src * size + j];
        if (k === 'aPaint') arr[dst] = 0;
        if (k === 'aProp') {
          arr[dst * 3] = 0;
          arr[dst * 3 + 2] = 0;
        }
      }
    }
    out.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  out.computeBoundingSphere();
  geo.dispose();
  return out;
}
