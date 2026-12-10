/**
 * The hero: scene, camera, renderer and the scroll-driven timeline.
 *
 *  Renderer → draws the scene into the <canvas> with WebGL, once per frame.
 *  Scene    → the container of everything that can be drawn (cards, particles, lights).
 *  Camera   → a perspective "eye"; we move it along keyframes as you scroll.
 *
 * Scroll progress p (0..1) comes in from GSAP ScrollTrigger via `setProgress()`.
 * Each frame we ease the internal p toward it, then derive EVERYTHING from p:
 * card poses, dissolve amount, particle morph, camera position. That makes the
 * animation fully scrubbable: scroll back up and it plays in reverse.
 */
import * as THREE from 'three';
import { parseCard } from '../lib/equity';
import type { DealResult } from '../lib/equityJobs';
import {
  CARD,
  FLOOR_Y,
  createCardAtlas,
  createCards,
  createDust,
  createGridFloor,
  createLights,
  createParticles,
  PROJECT_FACE,
  type CardSet,
  type ProjectFace,
  type DustSet,
  type ParticleSet,
} from './assets';
import { DEAL, SIM, TL, clamp01, easeInOut, lerp, seg, smooth } from './timeline';

export interface HeroSceneOptions {
  canvas: HTMLCanvasElement;
  /** Mobile / low-power: fewer particles, no DOF, simpler lighting, lower pixel ratio. */
  lite: boolean;
  /** prefers-reduced-motion: render one still frame and never animate. */
  staticMode: boolean;
  accent: string;
  background: string;
  deal: { hole: string[]; board: string[] };
  /** What each board card reveals when flipped (same order as deal.board). */
  projectFaces: ProjectFace[];
  /** Faces for the two hole cards (they link out: e.g. Codeforces, GitHub). */
  holeFaces: ProjectFace[];
  /** A board card was clicked (index into deal.board), or -1 for a click on empty space. */
  onCardClick?: (i: number) => void;
  /** A hole card was clicked (0 or 1). */
  onHoleClick?: (i: number) => void;
  /** A card was dealt or turned over (for sound effects). */
  onSound?: (kind: 'deal' | 'flip') => void;
  onFrame?: (p: number, dealT: number) => void;
}

const N = 52;
/** Deck positions the seven dealt cards are pulled from (spread across the fan). */
const DEALT_SLOTS = [40, 12, 30, 22, 5, 46, 18];
const BOARD_TILT = [0.035, -0.03, 0.012, -0.018, 0.022, -0.01, 0.016];

type V3 = [number, number, number];
interface Keyframe {
  p: number;
  pos: V3;
  target: V3;
}

export class HeroScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 0.1, 80);
  private cards: CardSet;
  private particles: ParticleSet | null = null;
  private dust: DustSet;
  private grid: THREE.GridHelper;
  private cfg: (typeof SIM)['desktop'] | (typeof SIM)['lite'];
  private dpr = 1;

  private dealtIndex = new Int8Array(N).fill(-1);
  private jitter = new Float32Array(N * 3);
  private layout = { ox: 0, oy: 0, dist: 1 };
  /** Seconds since the deal started (the deal runs on a clock, not on scroll). */
  private dealT = 0;

  private targetP = 0;
  private p = 0;
  private time = 0;
  private pointer = new THREE.Vector2();
  private pointerS = new THREE.Vector2();
  private running = false;
  private wantRunning = false;
  private raf = 0;
  private clock = new THREE.Clock(false);
  private sim: DealResult | null = null;

  // Board interaction: hover lift per dealt card, and the zoom-in "focus" on one card.
  private focusIdx = -1; // requested (deal index, or -1)
  private focusK = -1; // card the camera is zooming toward
  private focusP = 0; // 0 normal view … 1 fully zoomed
  private focusPoint = new THREE.Vector3();
  private hoverK = -1;
  private hoverS = new Float32Array(7);
  private ndc = new THREE.Vector2();
  private pointerInCanvas = false;
  private raycaster = new THREE.Raycaster();

  // Scratch objects, reused every frame to avoid garbage collection pauses.
  private _m = new THREE.Matrix4();
  private _pa = new THREE.Vector3();
  private _pb = new THREE.Vector3();
  private _qa = new THREE.Quaternion();
  private _qb = new THREE.Quaternion();
  private _qd = new THREE.Quaternion();
  private _e = new THREE.Euler();
  private _s = new THREE.Vector3(1, 1, 1);
  private _cp = new THREE.Vector3();
  private _ct = new THREE.Vector3();
  private _x = new THREE.Vector3(1, 0, 0);
  private _v = new THREE.Vector3();

  /** Waits for webfonts (so card indices use Inter Tight), then builds the scene. */
  static async create(opts: HeroSceneOptions): Promise<HeroScene> {
    try {
      await Promise.race([
        Promise.all([
          document.fonts.load('600 40px "Inter Tight"'),
          document.fonts.load('500 40px "JetBrains Mono"'),
        ]),
        new Promise((r) => setTimeout(r, 1200)),
      ]);
    } catch {
      /* fonts are optional */
    }
    return new HeroScene(opts);
  }

  private constructor(private opts: HeroSceneOptions) {
    const { canvas, lite, accent, background } = opts;
    this.cfg = lite ? SIM.lite : SIM.desktop;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !lite,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.dpr = Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setClearColor(background, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    const bg = new THREE.Color(background);
    const accentColor = new THREE.Color(accent);
    this.scene.background = bg;
    this.scene.fog = new THREE.Fog(bg, 7, 19);
    for (const l of createLights(lite)) this.scene.add(l);

    // Deck order: the 7 dealt cards sit at DEALT_SLOTS, the rest are a seeded shuffle.
    const dealt = [...opts.deal.hole, ...opts.deal.board].map(parseCard);
    const rest = Array.from({ length: N }, (_, c) => c).filter((c) => !dealt.includes(c));
    let s = 7;
    for (let i = rest.length - 1; i > 0; i--) {
      s = (s * 16807) % 2147483647;
      const j = s % (i + 1);
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    const faces: number[] = [];
    for (let i = 0, r = 0; i < N; i++) {
      const k = DEALT_SLOTS.indexOf(i);
      if (k >= 0) {
        // Atlas row 4: board project faces in columns 0-4, hole-card faces in 5-6.
        const face =
          k >= 2 ? (k - 2 < opts.projectFaces.length ? PROJECT_FACE + (k - 2) : -1) : k < opts.holeFaces.length ? PROJECT_FACE + 5 + k : -1;
        faces.push(face >= 0 ? face : dealt[k]);
        this.dealtIndex[i] = k;
      } else faces.push(rest[r++]);
    }
    for (let i = 0; i < N * 3; i++) this.jitter[i] = Math.random() * 2 - 1;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const atlas = createCardAtlas(lite ? 128 : 224, accent, Math.min(8, maxAniso), [
      ...Array.from({ length: 5 }, (_, i) => opts.projectFaces[i] ?? null),
      ...opts.holeFaces.slice(0, 2),
    ]);
    this.cards = createCards(faces, atlas, accentColor);
    this.scene.add(this.cards.mesh);

    this.dust = createDust(this.cfg.dust, new THREE.Color('#d9dbe0'));
    this.dust.uniforms.uBokeh.value = lite ? 0 : 1;
    this.dust.uniforms.uPixelRatio.value = this.dpr;
    this.scene.add(this.dust.points);

    this.grid = createGridFloor(new THREE.Color('#3a3d44'));
    this.scene.add(this.grid);

    this.resize();
    document.addEventListener('visibilitychange', this.onVisibility);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('click', this.onClick);
    if (opts.staticMode) {
      this.p = this.targetP = TL.staticFrame;
      this.dealT = DEAL.end;
    }
    this.frame();
  }

  /* ── Public API ───────────────────────────────────────────────────────── */

  setProgress(p: number) {
    this.targetP = clamp01(p);
  }

  /** Normalised pointer, -1..1 on both axes. Adds a gentle parallax tilt. */
  setPointer(x: number, y: number) {
    this.pointer.set(x, y);
  }

  /** Monte Carlo results arrived from the worker → build the particle plot. */
  setSimulation(sim: DealResult) {
    this.sim = sim;
    this.buildParticles();
    if (this.opts.staticMode) this.frame();
  }

  /** Gather the cards up and deal again from the top. */
  redeal() {
    if (this.opts.staticMode) return;
    this.focusIdx = -1;
    this.focusK = -1;
    this.focusP = 0;
    this.dealT = 0;
  }

  /** Seconds into the deal (DEAL.end = fully dealt). */
  getDealT() {
    return this.dealT;
  }

  /** Zoom the camera in on board card `i`, or back out with -1. */
  setFocus(i: number) {
    const k = i >= 0 && i < 5 ? i + 2 : -1;
    this.focusIdx = k;
    if (k >= 0) {
      const d = this.dealtPose(k);
      if (this.focusK < 0 || this.focusP === 0) this.focusPoint.set(d.x, d.y, d.z);
      this.focusK = k;
    }
    if (this.opts.staticMode || !this.running) {
      this.focusP = k >= 0 ? 1 : 0;
      if (k >= 0) this.focusPoint.set(this.dealtPose(k).x, this.dealtPose(k).y, this.dealtPose(k).z);
      else this.focusK = -1;
      this.frame();
    }
  }

  /** Called when the hero scrolls in/out of view. */
  setActive(active: boolean) {
    this.wantRunning = active;
    this.syncRunning();
  }

  resize() {
    const c = this.renderer.domElement;
    const w = c.clientWidth || window.innerWidth;
    const h = c.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.computeLayout();
    if (this.particles) this.particles.setStarts(this.computeStarts(this.particles.points.geometry.attributes.position.count));
    if (this.opts.staticMode || !this.running) this.frame();
  }

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.onVisibility);
    const c = this.renderer.domElement;
    c.removeEventListener('pointermove', this.onPointerMove);
    c.removeEventListener('pointerleave', this.onPointerLeave);
    c.removeEventListener('click', this.onClick);
    this.cards.dispose();
    this.particles?.dispose();
    this.dust.dispose();
    this.renderer.dispose();
  }

  /* ── Loop ─────────────────────────────────────────────────────────────── */

  private onVisibility = () => this.syncRunning();

  private syncRunning() {
    const should = this.wantRunning && !document.hidden && !this.opts.staticMode;
    if (should === this.running) return;
    this.running = should;
    if (should) {
      this.clock.start();
      this.raf = requestAnimationFrame(this.loop);
    } else {
      this.clock.stop();
      cancelAnimationFrame(this.raf);
    }
  }

  private loop = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 1 / 20);
    this.time += dt;
    // Exponential smoothing: frame-rate independent "ease toward target".
    const k = 1 - Math.exp(-dt * 6);
    this.p += (this.targetP - this.p) * k;
    this.pointerS.lerp(this.pointer, 1 - Math.exp(-dt * 3));
    if (this.dealT < DEAL.end) {
      const prev = this.dealT;
      this.dealT = Math.min(DEAL.end, this.dealT + dt);
      const crossed = (at: number) => prev < at && this.dealT >= at;
      // A quick riffle as the deck spreads, then one snap per dealt card and one per flip.
      for (const at of [0.04, 0.12, 0.2, 0.28, 0.36]) if (crossed(at)) this.opts.onSound?.('deal');
      for (const w of DEAL.deal) if (crossed(w[0] + 0.05)) this.opts.onSound?.('deal');
      for (const w of DEAL.flip) if (w && crossed(w[0])) this.opts.onSound?.('flip');
    }
    for (let k = 0; k < 7; k++) {
      this.hoverS[k] += ((k === this.hoverK ? 1 : 0) - this.hoverS[k]) * (1 - Math.exp(-dt * 12));
    }
    // Zoom: ease focusP toward 0/1 and glide the focus point between cards.
    const fT = this.focusIdx >= 0 ? 1 : 0;
    if (this.focusP !== fT) {
      this.focusP += Math.sign(fT - this.focusP) * Math.min(Math.abs(fT - this.focusP), dt / 0.7);
      if (this.focusP === 0) this.focusK = -1;
    }
    if (this.focusK >= 0) {
      const d = this.dealtPose(this.focusK);
      this._pb.set(d.x, d.y, d.z);
      this.focusPoint.lerp(this._pb, 1 - Math.exp(-dt * 6));
    }
    if (this.pointerInCanvas) this.pick();
    this.frame();
  };

  /* ── Picking: which board card is under the pointer? ──────────────────── */

  private onPointerMove = (e: PointerEvent) => {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.pointerInCanvas = true;
    if (!this.running) this.pick();
  };

  private onPointerLeave = () => {
    this.pointerInCanvas = false;
    this.setHover(-1);
  };

  private onClick = (e: MouseEvent) => {
    this.onPointerMove(e as PointerEvent);
    this.pick();
    const p = this.p;
    if (p < TL.interactive[0] || p > TL.interactive[1]) return;
    if (this.hoverK >= 0 && this.hoverK < 2) return this.opts.onHoleClick?.(this.hoverK);
    this.opts.onCardClick?.(this.hoverK >= 2 ? this.hoverK - 2 : -1);
  };

  private pick() {
    const p = this.p;
    if (p < TL.interactive[0] || p > TL.interactive[1] || !this.cards.mesh.visible) return this.setHover(-1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    // Instance matrices change every frame, so the cached bounding sphere would be stale.
    this.cards.mesh.boundingSphere = null;
    const hit = this.raycaster.intersectObject(this.cards.mesh, false)[0];
    const k = hit?.instanceId !== undefined ? this.dealtIndex[hit.instanceId] : -1;
    const ok =
      k >= 0 &&
      this.dealT >= DEAL.deal[k][1] &&
      (k < 2 ? k < this.opts.holeFaces.length : k - 2 < this.opts.projectFaces.length);
    this.setHover(ok ? k : -1);
  }

  private setHover(k: number) {
    if (k === this.hoverK) return;
    this.hoverK = k;
    this.renderer.domElement.style.cursor = k >= 0 ? 'pointer' : '';
    if (this.opts.staticMode) {
      this.hoverS.fill(0);
      if (k >= 0) this.hoverS[k] = 1;
      this.frame();
    }
  }

  private frame() {
    const p = this.p;
    const t = this.time;
    this.updateCamera(p);
    this.updateCards(p, t);
    this.updateParticles(p, t);

    const g = smooth(seg(p, ...TL.grid)) * 0.6;
    (this.grid.material as THREE.LineBasicMaterial).opacity = g;
    this.grid.visible = g > 0.001;

    const du = this.dust.uniforms;
    du.uTime.value = t;
    du.uFocus.value = this._cp.distanceTo(this._ct);
    du.uOpacity.value = 1 - 0.6 * seg(p, 0.12, 0.3);

    this.renderer.render(this.scene, this.camera);
    this.opts.onFrame?.(p, this.dealT);
  }

  /* ── Layout & camera ──────────────────────────────────────────────────── */

  private computeLayout() {
    const aspect = this.camera.aspect;
    const portrait = aspect < 1;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const hw = 5.6 * tanHalf * aspect; // visible half-width (world units) at the deal distance
    let dist: number;
    let ox = 0;
    if (portrait) {
      // Pull the camera back on narrow screens so the 5-card board still fits.
      dist = Math.max(1, 2.15 / hw);
    } else {
      // Landscape: the board must sit LEFT of the equity panel (CSS: min(380px, 34vw) + gutter).
      // Work in normalised screen x (-1 left … 1 right), then convert to world units.
      const W = this.renderer.domElement.clientWidth || window.innerWidth;
      const panel = (Math.min(380, 0.34 * W) + 80) / W;
      const left = -0.94;
      const right = 1 - 2 * panel;
      const boardWidth = 3.75; // 5 cards incl. spacing and tilt
      dist = Math.max(1, boardWidth / ((right - left) * hw));
      ox = ((left + right) / 2) * hw * dist;
    }
    this.layout = {
      ox,
      // Landscape: name sits above the board. Portrait: name above, panel below.
      oy: portrait ? 0.35 : -0.38,
      dist,
    };
  }

  private keyframes(): Keyframe[] {
    return [
      { p: 0.0, pos: [0, 0.0, 5.6], target: [0, -0.1, 0] }, // the dealt board
      { p: 0.12, pos: [0, 0.0, 5.6], target: [0, -0.1, 0] },
      { p: 0.22, pos: [0.7, 0.7, 7.0], target: [0, 0, 0] },
      { p: 0.42, pos: [2.7, 1.15, 6.1], target: [0, -0.05, 0] },
      { p: 0.5, pos: [2.2, 1.6, 6.3], target: [0, -0.15, 0] },
      { p: 0.75, pos: [0.4, 3.6, 5.0], target: [0, FLOOR_Y, -0.6] },
      { p: 1.0, pos: [0, 4.6, 3.3], target: [0, FLOOR_Y, -1.8] },
    ];
  }


  private updateCamera(p: number) {
    const kf = this.keyframes();
    let i = 0;
    while (i < kf.length - 2 && p > kf[i + 1].p) i++;
    const a = kf[i];
    const b = kf[i + 1];
    const t = easeInOut(seg(p, a.p, b.p));
    const target = this._ct.set(lerp(a.target[0], b.target[0], t), lerp(a.target[1], b.target[1], t), lerp(a.target[2], b.target[2], t));
    const pos = this._cp.set(lerp(a.pos[0], b.pos[0], t), lerp(a.pos[1], b.pos[1], t), lerp(a.pos[2], b.pos[2], t));
    // Narrow screens: scale the camera's distance from its target.
    const d = this.layout.dist;
    pos.sub(target).multiplyScalar(d).add(target);
    // Zoom in on a clicked board card: the card sits left of the panel (desktop) or above it (phone).
    if (this.focusP > 0) {
      const e = easeInOut(this.focusP);
      const portrait = this.camera.aspect < 1;
      // Look at a point just beside the card, from straight in front of it.
      const look = this._v.copy(this.focusPoint).add(portrait ? this._pb.set(0, -0.55, 0) : this._pb.set(0.62, 0, 0));
      target.lerp(look, e);
      pos.lerp(look.add(this._pb.set(0, 0, portrait ? 3.6 : 2.3)), e);
    }
    // Mouse parallax (fades out once we're looking down at the floor, and while zoomed in).
    const par = (1 - 0.7 * seg(p, 0.6, 0.85)) * (1 - 0.75 * easeInOut(this.focusP));
    pos.x += this.pointerS.x * 0.22 * par;
    pos.y += this.pointerS.y * 0.14 * par;
    this.camera.position.copy(pos);
    this.camera.lookAt(target);
  }

  /* ── Cards ────────────────────────────────────────────────────────────── */

  private stackPose(i: number, t: number, outP: THREE.Vector3, outQ: THREE.Quaternion) {
    const { ox: deckX, oy: deckY } = this.layout;
    this._e.set(
      -0.32 + Math.sin(t * 0.21) * 0.08 - this.pointerS.y * 0.22,
      Math.PI + Math.sin(t * 0.27) * 0.62 + this.pointerS.x * 0.35,
      0.12,
      'XYZ',
    );
    outQ.setFromEuler(this._e);
    const j = i * 3;
    outP.set(this.jitter[j] * 0.008, this.jitter[j + 1] * 0.008, (i - 25.5) * 0.0055).applyQuaternion(outQ);
    outP.x += deckX;
    outP.y += deckY + Math.sin(t * 0.8) * 0.04;
    this._qd.setFromAxisAngle(this._x.set(0, 0, 1), this.jitter[j + 2] * 0.012);
    outQ.multiply(this._qd);
  }

  private fanAngle(i: number) {
    return ((i / (N - 1)) * 2 - 1) * 0.95;
  }

  private fanPose(i: number, outP: THREE.Vector3, outQ: THREE.Quaternion) {
    const { ox, oy } = this.layout;
    const a = this.fanAngle(i);
    const R = 2.3;
    outP.set(ox + Math.sin(a) * R, oy + 0.1 - R + Math.cos(a) * R, -1.4 + i * 0.003);
    this._e.set(0, Math.PI, -a, 'ZYX'); // flip face-down, then lean along the arc
    outQ.setFromEuler(this._e);
  }

  private dealtPose(k: number): { x: number; y: number; z: number; rz: number } {
    const { ox, oy } = this.layout;
    if (k < 2) return { x: ox + (k === 0 ? -0.37 : 0.37), y: oy - 0.76, z: 0.12, rz: BOARD_TILT[k] };
    const b = k - 2;
    return { x: ox + (b - 2) * 0.74, y: oy + 0.4, z: 0, rz: BOARD_TILT[k] };
  }

  private updateCards(p: number, t: number) {
    const mesh = this.cards.mesh;
    const dissolve = seg(p, ...TL.dissolve);
    this.cards.uniforms.uDissolve.value = dissolve;
    mesh.visible = dissolve < 1;
    if (!mesh.visible) return;

    const dt = this.dealT;
    const fan = seg(dt, ...DEAL.fan);
    const away = smooth(seg(dt, ...DEAL.undealtAway));
    for (let i = 0; i < N; i++) {
      const k = this.dealtIndex[i];
      const pos = this._pa;
      const q = this._qa;
      if (k >= 0 && dt >= DEAL.deal[k][0]) {
        // Being dealt (or already dealt): arc from the fan to its slot.
        // Hole cards land face-up; board cards land face-down and flip when clicked.
        this.fanPose(i, this._pb, this._qb);
        const e = easeInOut(seg(dt, ...DEAL.deal[k]));
        const d = this.dealtPose(k);
        const fw = DEAL.flip[k];
        const f = fw ? easeInOut(seg(dt, ...fw)) : 1;
        const ryEnd = k < 2 ? 0 : Math.PI * (1 - f);
        const z = k === this.focusK ? easeInOut(this.focusP) : 0;
        // While zoomed in, every other dealt card sinks back into the dark.
        const away = this.focusK >= 0 && k !== this.focusK ? easeInOut(this.focusP) : 0;
        pos.set(lerp(this._pb.x, d.x, e), lerp(this._pb.y, d.y, e), lerp(this._pb.z, d.z, e));
        pos.z += Math.sin(Math.PI * e) * 0.9 + Math.sin(Math.PI * f) * 0.4 + this.hoverS[k] * 0.1 * (1 - z) + z * 0.12 - away * 4.5;
        pos.y += Math.sin(Math.PI * e) * 0.15 + Math.sin(t * 0.9 + k) * 0.012 * e * (1 - z) + this.hoverS[k] * 0.04 * (1 - z);
        if (away > 0) {
          // Spread outward from the focused card and sink, clearing the shot.
          const fx = this.dealtPose(this.focusK).x;
          pos.x += Math.sign(pos.x - fx || 1) * away * 1.6;
          pos.y -= away * 0.6;
        }
        this._e.set(0, lerp(Math.PI, ryEnd, e), lerp(lerp(-this.fanAngle(i), d.rz, e), 0, z), 'ZYX');
        q.setFromEuler(this._e);
      } else {
        const sf = smooth(clamp01(fan * 1.3 - (i / N) * 0.3));
        this.stackPose(i, t, pos, q);
        if (sf > 0) {
          this.fanPose(i, this._pb, this._qb);
          pos.lerp(this._pb, sf);
          q.slerp(this._qb, sf);
        }
        if (k < 0 && away > 0) {
          pos.y -= away * 3.4;
          pos.z -= away * 1.6;
          pos.x *= 1 + away * 0.3;
          this._qd.setFromAxisAngle(this._x.set(1, 0, 0), away * 0.9);
          q.premultiply(this._qd);
        }
      }
      this._m.compose(pos, q, this._s);
      mesh.setMatrixAt(i, this._m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  /* ── Particles (Monte Carlo convergence plot) ─────────────────────────── */

  private buildParticles() {
    const sim = this.sim;
    if (!sim) return;
    this.particles?.dispose();
    if (this.particles) this.scene.remove(this.particles.points);

    const { paths, samples, estimates, truth } = sim;
    const nTruth = this.cfg.truthParticles;
    const count = paths * samples + nTruth;
    const targets = new Float32Array(count * 3);
    const kinds = new Float32Array(count);
    const X0 = -2.6, XW = 5.2, YK = 5.5, YMAX = 1.45, Z0 = 2.6;

    for (let j = 0; j < paths; j++) {
      for (let s = 0; s < samples; s++) {
        const idx = j * samples + s;
        const f = s / (samples - 1);
        const err = estimates[idx] - truth;
        targets[idx * 3] = X0 + f * XW + (Math.random() - 0.5) * 0.01;
        targets[idx * 3 + 1] = YMAX * Math.tanh((err * YK) / YMAX); // soft clamp: wild early estimates bend in, not pile up
        targets[idx * 3 + 2] = ((j + 0.5) / paths - 0.5) * Z0 * (1 - 0.82 * Math.sqrt(f));
      }
    }
    for (let q = 0; q < nTruth; q++) {
      const idx = paths * samples + q;
      targets[idx * 3] = X0 + (q / (nTruth - 1)) * XW;
      targets[idx * 3 + 1] = 0;
      targets[idx * 3 + 2] = 0;
      kinds[idx] = 1;
    }

    this.particles = createParticles(
      this.computeStarts(count),
      targets,
      kinds,
      { base: new THREE.Color('#e6e4dc'), accent: new THREE.Color(this.opts.accent) },
      this.opts.lite ? 22 : 18,
    );
    this.particles.uniforms.uPixelRatio.value = this.dpr;
    this.scene.add(this.particles.points);
  }

  /** Random points on the faces of the 7 dealt cards (where the dissolve "releases" them). */
  private computeStarts(count: number): Float32Array {
    const out = new Float32Array(count * 3);
    const v = this._pa;
    for (let i = 0; i < count; i++) {
      const k = i % 7;
      const d = this.dealtPose(k);
      this._e.set(0, 0, d.rz, 'ZYX');
      this._qa.setFromEuler(this._e);
      this._pb.set(d.x, d.y, d.z);
      this._m.compose(this._pb, this._qa, this._s);
      v.set((Math.random() - 0.5) * CARD.w, (Math.random() - 0.5) * CARD.h, 0).applyMatrix4(this._m);
      out[i * 3] = v.x;
      out[i * 3 + 1] = v.y;
      out[i * 3 + 2] = v.z;
    }
    return out;
  }

  private updateParticles(p: number, t: number) {
    const ps = this.particles;
    if (!ps) return;
    const u = ps.uniforms;
    const visible = p >= TL.particlesIn[0];
    ps.points.visible = visible;
    if (!visible) return;
    u.uTime.value = t;
    u.uMorph.value = seg(p, ...TL.morph);
    u.uFlatten.value = smooth(seg(p, ...TL.flatten));
    u.uOpacity.value = seg(p, ...TL.particlesIn) * (1 - 0.65 * seg(p, ...TL.particlesOut));
  }
}
