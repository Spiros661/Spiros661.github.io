/**
 * ALL geometry, materials and lights for the hero live here.
 *
 * Today everything is procedural (cards drawn onto a canvas texture atlas).
 * Phase 2 swap: replace `createCards()` with a version that loads a baked .glb via
 * `loadModel()` below and returns the same `CardSet` shape. scene.ts only talks to
 * the interfaces exported from this file, so it doesn't need to change.
 */
import * as THREE from 'three';

/* ── Shared constants ───────────────────────────────────────────────────── */

/** Card size in world units (poker ratio 2.5 : 3.5). */
export const CARD = { w: 0.64, h: 0.896 } as const;
export const FLOOR_Y = -1.25;

/** 52 faces in rows 0-3, the back at (13, 0), project faces in row 4. */
const ATLAS = { cols: 14, rows: 5, backCol: 13, projectRow: 4 } as const;
/** Card ids ≥ PROJECT_FACE draw a project face: id = PROJECT_FACE + board index. */
export const PROJECT_FACE = 52;

export interface ProjectFace {
  /** The board card it belongs to (corner index), e.g. parseCard('Qs'). */
  card: number;
  street: string;
  title: string;
  /** Replaces the default "STREET · 01" line above the title. */
  label?: string;
}

const INK = '#0d0e10';
const RED = '#b3242f';
const PAPER = '#efece4';

/* ── Card atlas (procedural card faces) ─────────────────────────────────── */

/** Suit shapes as vector paths (unit size, centred, y down) so they render identically on every OS. */
function suitPath(suit: number): Path2D {
  const p = new Path2D();
  switch (suit) {
    case 0: // clubs
      p.arc(0, -0.42, 0.33, 0, Math.PI * 2);
      p.moveTo(-0.09, 0.12);
      p.arc(-0.42, 0.12, 0.33, 0, Math.PI * 2);
      p.moveTo(0.75, 0.12);
      p.arc(0.42, 0.12, 0.33, 0, Math.PI * 2);
      p.moveTo(0.18, 0);
      p.arc(0, 0, 0.18, 0, Math.PI * 2);
      p.moveTo(-0.06, 0.1);
      p.quadraticCurveTo(-0.04, 0.8, -0.34, 1);
      p.lineTo(0.34, 1);
      p.quadraticCurveTo(0.04, 0.8, 0.06, 0.1);
      p.closePath();
      break;
    case 1: // diamonds
      p.moveTo(0, -1);
      p.quadraticCurveTo(0.32, -0.42, 0.72, 0);
      p.quadraticCurveTo(0.32, 0.42, 0, 1);
      p.quadraticCurveTo(-0.32, 0.42, -0.72, 0);
      p.quadraticCurveTo(-0.32, -0.42, 0, -1);
      p.closePath();
      break;
    case 2: // hearts
      p.moveTo(0, 0.92);
      p.bezierCurveTo(-0.22, 0.6, -0.98, 0.24, -0.98, -0.3);
      p.bezierCurveTo(-0.98, -0.8, -0.34, -1.02, 0, -0.56);
      p.bezierCurveTo(0.34, -1.02, 0.98, -0.8, 0.98, -0.3);
      p.bezierCurveTo(0.98, 0.24, 0.22, 0.6, 0, 0.92);
      p.closePath();
      break;
    default: // spades
      p.moveTo(0, -1);
      p.bezierCurveTo(0.22, -0.64, 0.98, -0.3, 0.98, 0.2);
      p.bezierCurveTo(0.98, 0.64, 0.44, 0.84, 0.08, 0.52);
      p.quadraticCurveTo(0.12, 0.84, 0.34, 1);
      p.lineTo(-0.34, 1);
      p.quadraticCurveTo(-0.12, 0.84, -0.08, 0.52);
      p.bezierCurveTo(-0.44, 0.84, -0.98, 0.64, -0.98, 0.2);
      p.bezierCurveTo(-0.98, -0.3, -0.22, -0.64, 0, -1);
      p.closePath();
  }
  return p;
}

function drawSuit(ctx: CanvasRenderingContext2D, path: Path2D, x: number, y: number, size: number, flip = false) {
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.rotate(Math.PI);
  ctx.scale(size / 2, size / 2);
  ctx.fill(path);
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Pip layouts for 2–10, as (x, y) in card-relative units. */
const L = 0.3, M = 0.5, R = 0.7;
const PIPS: Record<number, [number, number][]> = {
  2: [[M, 0.24], [M, 0.76]],
  3: [[M, 0.24], [M, 0.5], [M, 0.76]],
  4: [[L, 0.24], [R, 0.24], [L, 0.76], [R, 0.76]],
  5: [[L, 0.24], [R, 0.24], [M, 0.5], [L, 0.76], [R, 0.76]],
  6: [[L, 0.24], [R, 0.24], [L, 0.5], [R, 0.5], [L, 0.76], [R, 0.76]],
  7: [[L, 0.24], [R, 0.24], [M, 0.37], [L, 0.5], [R, 0.5], [L, 0.76], [R, 0.76]],
  8: [[L, 0.24], [R, 0.24], [M, 0.37], [L, 0.5], [R, 0.5], [M, 0.63], [L, 0.76], [R, 0.76]],
  9: [[L, 0.24], [R, 0.24], [L, 0.413], [R, 0.413], [M, 0.5], [L, 0.587], [R, 0.587], [L, 0.76], [R, 0.76]],
  10: [[L, 0.24], [R, 0.24], [M, 0.327], [L, 0.413], [R, 0.413], [L, 0.587], [R, 0.587], [M, 0.673], [L, 0.76], [R, 0.76]],
};

function drawFace(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rank: number, suit: number, suits: Path2D[]) {
  const pad = Math.round(w * 0.025);
  const cw = w - pad * 2, ch = h - pad * 2;
  const cx = x + pad, cy = y + pad;
  roundRect(ctx, cx, cy, cw, ch, cw * 0.075);
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = Math.max(1, w / 160);
  ctx.stroke();

  const color = suit === 1 || suit === 2 ? RED : INK;
  ctx.fillStyle = color;
  const label = rank === 8 ? '10' : '23456789TJQKA'[rank];

  // Corner indices (top-left, and rotated bottom-right).
  const corner = (flip: boolean) => {
    ctx.save();
    if (flip) {
      ctx.translate(cx + cw, cy + ch);
      ctx.rotate(Math.PI);
    } else ctx.translate(cx, cy);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 ${Math.round(cw * 0.17)}px "Inter Tight", "Helvetica Neue", Arial, sans-serif`;
    ctx.fillText(label, cw * 0.13, ch * 0.135);
    drawSuit(ctx, suits[suit], cw * 0.13, ch * 0.2, cw * 0.1);
    ctx.restore();
  };
  corner(false);
  corner(true);

  const pipSize = cw * 0.165;
  if (rank === 12) {
    drawSuit(ctx, suits[suit], cx + cw / 2, cy + ch / 2, cw * 0.36);
  } else if (rank >= 9) {
    // J, Q, K: minimal: a fine frame, a large letter and a pip.
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = Math.max(1, w / 200);
    ctx.strokeRect(cx + cw * 0.24, cy + ch * 0.17, cw * 0.52, ch * 0.66);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `500 ${Math.round(cw * 0.34)}px "Inter Tight", "Helvetica Neue", Arial, sans-serif`;
    ctx.fillText(label, cx + cw / 2, cy + ch * 0.45);
    drawSuit(ctx, suits[suit], cx + cw / 2, cy + ch * 0.66, cw * 0.11);
  } else {
    const n = rank + 2;
    for (const [px, py] of PIPS[n]) {
      drawSuit(ctx, suits[suit], cx + px * cw, cy + py * ch, pipSize, py > 0.55);
    }
  }
}

function drawBack(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, accent: string) {
  const pad = Math.round(w * 0.025);
  const cw = w - pad * 2, ch = h - pad * 2;
  const cx = x + pad, cy = y + pad;
  roundRect(ctx, cx, cy, cw, ch, cw * 0.075);
  ctx.fillStyle = '#111317';
  ctx.fill();
  ctx.save();
  ctx.clip();
  // Fine diagonal hatch.
  ctx.strokeStyle = 'rgba(236,235,230,0.07)';
  ctx.lineWidth = 1;
  for (let i = -ch; i < cw + ch; i += cw / 18) {
    ctx.beginPath();
    ctx.moveTo(cx + i, cy);
    ctx.lineTo(cx + i - ch, cy + ch);
    ctx.stroke();
  }
  ctx.restore();
  // Inner rule.
  ctx.strokeStyle = 'rgba(236,235,230,0.32)';
  ctx.lineWidth = Math.max(1, w / 180);
  roundRect(ctx, cx + cw * 0.07, cy + cw * 0.07, cw * 0.86, ch - cw * 0.14, cw * 0.04);
  ctx.stroke();
  // Monogram + accent tick.
  ctx.fillStyle = 'rgba(236,235,230,0.85)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `500 ${Math.round(cw * 0.13)}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillText('S·S', cx + cw / 2, cy + ch / 2);
  ctx.fillStyle = accent;
  ctx.fillRect(cx + cw / 2 - cw * 0.08, cy + ch / 2 + cw * 0.12, cw * 0.16, Math.max(1, w / 120));
}

/** Draws all 52 faces + one back into a single texture (one material, one draw call). */
/** A board card's face: its corner index, plus the project it stands for. */
function drawProjectFace(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, f: ProjectFace, n: number, suits: Path2D[], accent: string) {
  const pad = Math.round(w * 0.025);
  const cw = w - pad * 2, ch = h - pad * 2;
  const cx = x + pad, cy = y + pad;
  roundRect(ctx, cx, cy, cw, ch, cw * 0.075);
  ctx.fillStyle = PAPER;
  ctx.fill();
  const rank = f.card >> 2, suit = f.card & 3;
  const color = suit === 1 || suit === 2 ? RED : INK;
  const label = rank === 8 ? '10' : '23456789TJQKA'[rank];
  const sans = '"Inter Tight", "Helvetica Neue", Arial, sans-serif';
  const mono = '"JetBrains Mono", ui-monospace, monospace';
  // Corner indices.
  for (const flip of [false, true]) {
    ctx.save();
    if (flip) {
      ctx.translate(cx + cw, cy + ch);
      ctx.rotate(Math.PI);
    } else ctx.translate(cx, cy);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 ${Math.round(cw * 0.15)}px ${sans}`;
    ctx.fillText(label, cw * 0.12, ch * 0.12);
    drawSuit(ctx, suits[suit], cw * 0.12, ch * 0.18, cw * 0.09);
    ctx.restore();
  }
  // Street + number.
  ctx.fillStyle = 'rgba(13,14,16,0.55)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `500 ${Math.round(cw * 0.065)}px ${mono}`;
  ctx.fillText((f.label ?? `${f.street} · ${String(n + 1).padStart(2, '0')}`).toUpperCase(), cx + cw / 2, cy + ch * 0.3);
  // Title, wrapped onto up to 3 lines.
  ctx.fillStyle = INK;
  let size = Math.round(cw * 0.12);
  const maxW = cw * 0.72;
  const wrap = () => {
    ctx.font = `600 ${size}px ${sans}`;
    const lines: string[] = [];
    let line = '';
    for (const word of f.title.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxW && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    lines.push(line);
    return lines;
  };
  let lines = wrap();
  while ((lines.length > 3 || lines.some((l) => ctx.measureText(l).width > maxW)) && size > 8) {
    size -= 1;
    lines = wrap();
  }
  const lh = size * 1.12;
  const top = cy + ch * 0.52 - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => ctx.fillText(l, cx + cw / 2, top + i * lh));
  // Accent rule.
  ctx.fillStyle = accent;
  ctx.fillRect(cx + cw / 2 - cw * 0.08, top + lines.length * lh - lh * 0.25, cw * 0.16, Math.max(2, w / 90));
}

export function createCardAtlas(
  cellW: number,
  accent: string,
  anisotropy: number,
  /** Custom faces for atlas row 4, by column; null leaves a column empty. */
  projectFaces: (ProjectFace | null)[] = [],
): THREE.CanvasTexture {
  const cellH = Math.round(cellW * (CARD.h / CARD.w));
  const canvas = document.createElement('canvas');
  canvas.width = cellW * ATLAS.cols;
  canvas.height = cellH * ATLAS.rows;
  const ctx = canvas.getContext('2d')!;
  const suits = [0, 1, 2, 3].map(suitPath);
  for (let suit = 0; suit < 4; suit++) {
    for (let rank = 0; rank < 13; rank++) drawFace(ctx, rank * cellW, suit * cellH, cellW, cellH, rank, suit, suits);
  }
  drawBack(ctx, ATLAS.backCol * cellW, 0, cellW, cellH, accent);
  projectFaces.slice(0, ATLAS.cols).forEach((f, i) => {
    if (f) drawProjectFace(ctx, i * cellW, ATLAS.projectRow * cellH, cellW, cellH, f, i, suits, accent);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

/* ── Cards (one InstancedMesh for all 52) ───────────────────────────────── */

export interface CardSet {
  mesh: THREE.InstancedMesh;
  uniforms: { uDissolve: THREE.IUniform<number> };
  dispose(): void;
}

/**
 * A card = two back-to-back quads in ONE geometry (front faces +z, back faces -z).
 * Per-instance attributes tell the shader which atlas cell to show and give each card
 * a random seed for the dissolve noise. The material is a normal MeshStandardMaterial
 * (so lighting is real) patched with `onBeforeCompile` to read the atlas + dissolve.
 */
export function createCards(faces: number[], atlas: THREE.Texture, accent: THREE.Color): CardSet {
  const front = new THREE.PlaneGeometry(CARD.w, CARD.h);
  front.translate(0, 0, 0.0015);
  const back = new THREE.PlaneGeometry(CARD.w, CARD.h);
  back.rotateY(Math.PI);
  back.translate(0, 0, -0.0015);

  const geo = mergeQuads(front, back);
  const count = faces.length;
  const cell = new Float32Array(count * 2);
  const seed = new Float32Array(count);
  faces.forEach((card, i) => {
    if (card >= PROJECT_FACE) {
      cell[i * 2] = card - PROJECT_FACE;
      cell[i * 2 + 1] = ATLAS.rows - 1 - ATLAS.projectRow;
    } else {
      cell[i * 2] = card >> 2; // column = rank
      cell[i * 2 + 1] = ATLAS.rows - 1 - (card & 3); // row (flipped: texture v=0 is the bottom)
    }
    seed[i] = ((i * 0.6180339887) % 1) * 0.999;
  });
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));

  const uniforms = {
    uAtlas: { value: atlas },
    uGrid: { value: new THREE.Vector2(ATLAS.cols, ATLAS.rows) },
    uDissolve: { value: 0 },
    uAccent: { value: accent },
  };

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, metalness: 0, alphaTest: 0.5 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute float aSide;
        attribute vec2 aUv;
        attribute vec2 aCell;
        attribute float aSeed;
        uniform vec2 uGrid;
        varying vec2 vAtlasUv;
        varying vec2 vLocalUv;
        varying float vSeed;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        vec2 cellIdx = aSide > 0.5 ? vec2(${ATLAS.backCol}.0, ${ATLAS.rows - 1}.0) : aCell;
        vAtlasUv = (cellIdx + aUv) / uGrid;
        vLocalUv = aUv;
        vSeed = aSeed;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D uAtlas;
        uniform float uDissolve;
        uniform vec3 uAccent;
        varying vec2 vAtlasUv;
        varying vec2 vLocalUv;
        varying float vSeed;
        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
                     mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        diffuseColor *= texture2D(uAtlas, vAtlasUv);
        float dEdge = 0.0;
        float dLocal = clamp(uDissolve * 1.4 - vSeed * 0.4, 0.0, 1.0);
        if (dLocal > 0.0) {
          float dn = vnoise(vLocalUv * vec2(7.0, 9.8) + vSeed * 17.0) * 0.8 + hash12(floor(vLocalUv * 90.0) + vSeed) * 0.2;
          float thr = dLocal * 1.08 - 0.04;
          if (dn < thr) discard;
          dEdge = 1.0 - smoothstep(0.0, 0.05, dn - thr);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += uAccent * dEdge * 2.0;`,
      );
  };
  mat.customProgramCacheKey = () => 'card-atlas-v1';

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;

  return {
    mesh,
    uniforms,
    dispose() {
      geo.dispose();
      mat.dispose();
      atlas.dispose();
    },
  };
}

/** Merges the two card quads and tags them with `aSide` (0 front, 1 back) + a copy of uv. */
function mergeQuads(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const attr = (name: string) => {
    const A = a.getAttribute(name).array as Float32Array;
    const B = b.getAttribute(name).array as Float32Array;
    const out = new Float32Array(A.length + B.length);
    out.set(A);
    out.set(B, A.length);
    return out;
  };
  geo.setAttribute('position', new THREE.BufferAttribute(attr('position'), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(attr('normal'), 3));
  const uv = attr('uv');
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aUv', new THREE.BufferAttribute(uv.slice(), 2));
  const va = a.getAttribute('position').count;
  const vb = b.getAttribute('position').count;
  const side = new Float32Array(va + vb);
  side.fill(1, va);
  geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  const ia = Array.from(a.getIndex()!.array);
  const ib = Array.from(b.getIndex()!.array, (i) => i + va);
  geo.setIndex([...ia, ...ib]);
  a.dispose();
  b.dispose();
  return geo;
}

/* ── Particles (Monte Carlo paths) ──────────────────────────────────────── */

export interface ParticleSet {
  points: THREE.Points;
  uniforms: {
    uMorph: THREE.IUniform<number>;
    uFlatten: THREE.IUniform<number>;
    uOpacity: THREE.IUniform<number>;
    uTime: THREE.IUniform<number>;
    uPixelRatio: THREE.IUniform<number>;
  };
  /** Rewrites start positions (on the dealt cards). Call when the card layout changes. */
  setStarts(starts: Float32Array): void;
  dispose(): void;
}

/**
 * One THREE.Points object = one draw call for every particle.
 * `position` = where the particle starts (on a dealt card), `aTarget` = its spot on a
 * Monte Carlo path. The vertex shader morphs between the two on the GPU.
 */
export function createParticles(
  starts: Float32Array,
  targets: Float32Array,
  kinds: Float32Array,
  colors: { base: THREE.Color; accent: THREE.Color },
  pointSize: number,
): ParticleSet {
  const count = kinds.length;
  const geo = new THREE.BufferGeometry();
  const startAttr = new THREE.BufferAttribute(starts, 3);
  geo.setAttribute('position', startAttr);
  geo.setAttribute('aTarget', new THREE.BufferAttribute(targets, 3));
  geo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  const rand = new Float32Array(count);
  for (let i = 0; i < count; i++) rand[i] = Math.random();
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));

  const uniforms = {
    uMorph: { value: 0 },
    uFlatten: { value: 0 },
    uOpacity: { value: 0 },
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uSize: { value: pointSize },
    uFloorY: { value: FLOOR_Y },
    uColor: { value: colors.base },
    uAccent: { value: colors.accent },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uMorph, uFlatten, uTime, uSize, uPixelRatio, uOpacity, uFloorY;
      attribute vec3 aTarget;
      attribute float aRand;
      attribute float aKind;
      varying float vAlpha;
      varying float vKind;
      void main() {
        float t = clamp((uMorph - aRand * 0.35) / 0.65, 0.0, 1.0);
        float e = t * t * (3.0 - 2.0 * t);
        vec3 p = mix(position, aTarget, e);
        float mid = sin(e * 3.14159);
        p += vec3(sin(aRand * 40.0 + uTime * 0.6), cos(aRand * 53.0 + uTime * 0.5), sin(aRand * 71.0 + uTime * 0.4)) * 0.45 * mid;
        p.y = mix(p.y, uFloorY + 0.002, uFlatten);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = uSize * (aKind > 0.5 ? 1.7 : 1.0);
        gl_PointSize = max(1.0, size * uPixelRatio / -mv.z);
        vAlpha = uOpacity * (aKind > 0.5 ? 0.95 : 0.28 + 0.3 * aRand);
        vKind = aKind;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, uAccent;
      varying float vAlpha;
      varying float vKind;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.05, d) * vAlpha;
        gl_FragColor = vec4(mix(uColor, uAccent, vKind) * a, a);
        #include <colorspace_fragment>
      }`,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  return {
    points,
    uniforms,
    setStarts(s) {
      startAttr.array.set(s);
      startAttr.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

/* ── Grid floor ─────────────────────────────────────────────────────────── */

export function createGridFloor(color: THREE.Color): THREE.GridHelper {
  const grid = new THREE.GridHelper(18, 36, color, color);
  grid.position.y = FLOOR_Y;
  const m = grid.material as THREE.LineBasicMaterial;
  m.transparent = true;
  m.opacity = 0;
  m.depthWrite = false;
  grid.visible = false;
  return grid;
}

/* ── Lighting ───────────────────────────────────────────────────────────── */

/** Soft key light + cool rim light + low ambient fill. Mobile drops the rim. */
export function createLights(lite: boolean): THREE.Object3D[] {
  const hemi = new THREE.HemisphereLight(0xdfe4ef, 0x0a0b0d, lite ? 1.0 : 0.55);
  const key = new THREE.DirectionalLight(0xfff3e6, lite ? 2.0 : 2.4);
  key.position.set(2.5, 3.5, 5);
  if (lite) return [hemi, key];
  const rim = new THREE.DirectionalLight(0xbfd4ff, 2.2);
  rim.position.set(-4, 2.5, -5);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35);
  fill.position.set(-3, -1, 4);
  return [hemi, key, rim, fill];
}

/* ── Phase 2: baked glTF models ─────────────────────────────────────────── */

/**
 * Loads a baked, meshopt-compressed .glb from /public/models.
 * Not used yet. In phase 2, call this from a new `createCards()` and keep the
 * same `CardSet` return shape (see README → "Phase 2: Blender → glTF").
 */
export async function loadModel(url: string): Promise<THREE.Group> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url);
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      // Baked lighting lives in the texture: use an unlit material so it isn't lit twice.
      const old = mesh.material as THREE.MeshStandardMaterial;
      mesh.material = new THREE.MeshBasicMaterial({ map: old.map ?? null });
      old.dispose();
    }
  });
  return gltf.scene;
}

/* ── Dust motes (cheap depth of field) ──────────────────────────────────── */

export interface DustSet {
  points: THREE.Points;
  uniforms: {
    uTime: THREE.IUniform<number>;
    uFocus: THREE.IUniform<number>;
    uBokeh: THREE.IUniform<number>;
    uPixelRatio: THREE.IUniform<number>;
    uOpacity: THREE.IUniform<number>;
  };
  dispose(): void;
}

/**
 * Faint motes floating around the deck. Depth of field is faked per-particle:
 * the further a mote is from the focus distance, the bigger and fainter its disc
 * (a "circle of confusion"). Much cheaper than a post-processing bokeh pass, and
 * `uBokeh = 0` turns it off on mobile.
 */
export function createDust(count: number, color: THREE.Color): DustSet {
  const pos = new Float32Array(count * 3);
  const rand = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 12;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 7;
    pos[i * 3 + 2] = -7 + Math.random() * 10;
    rand[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));
  const uniforms = {
    uTime: { value: 0 },
    uFocus: { value: 5.5 },
    uBokeh: { value: 1 },
    uPixelRatio: { value: 1 },
    uOpacity: { value: 1 },
    uColor: { value: color },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime, uFocus, uBokeh, uPixelRatio, uOpacity;
      attribute float aRand;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.07 + aRand * 31.0) * 0.35;
        p.y += cos(uTime * 0.05 + aRand * 19.0) * 0.35;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float base = 2.0;
        float coc = abs(-mv.z - uFocus) * uBokeh * 3.2;
        float size = base + coc;
        gl_PointSize = size * uPixelRatio;
        vAlpha = uOpacity * (0.25 + 0.45 * aRand) * clamp((base * base) / (size * size) * 1.6, 0.035, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.36, d) * vAlpha;
        gl_FragColor = vec4(uColor * a, a);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    points,
    uniforms,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
