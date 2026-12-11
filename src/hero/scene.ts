/**
 * The table: a deck fans out, seven cards are dealt into one row (your hand on
 * the left, the board on the right), and clicking a card "opens" it: the card
 * glides to the centre of the screen, then turns edge-on. At that moment the
 * page swaps in an HTML card of exactly the same size that finishes the turn
 * and shows the details on its back (crisp, selectable text, real links).
 *
 *  Renderer → draws the scene into the <canvas> with WebGL, once per frame.
 *  Scene    → everything that can be drawn (cards, dust, lights).
 *  Camera   → a fixed perspective "eye" with a little mouse parallax.
 *
 * Opening a card never moves the camera. The card itself comes toward the
 * viewer, and the other cards dim and sink back. Because the opened card is
 * always the closest thing to the camera, nothing can cut through it.
 */
import * as THREE from 'three';
import { CARD, createCardAtlas, createCards, createDust, createFaceSheet, createLights, PROJECT_FACE, type CardSet, type DustSet, type ProjectFace } from './assets';
import { DEAL, clamp01, easeInOut, lerp, seg, smooth } from './timeline';

export type SceneSound = 'shuffle' | 'deal' | 'flip';

export interface HeroSceneOptions {
  canvas: HTMLCanvasElement;
  /** Mobile / low-power: fewer motes, simpler lighting, lower pixel ratio. */
  lite: boolean;
  /** prefers-reduced-motion: no animation, render on demand. */
  staticMode: boolean;
  accent: string;
  background: string;
  /** The seven dealt cards in deal order (2 hand + 5 board), as card ids. */
  dealt: number[];
  /** What each dealt card shows face up (same order). */
  faces: ProjectFace[];
  /** A dealt card was clicked (0..6), or -1 for a click on empty table. */
  onCardClick?: (i: number) => void;
  /** Hover changed (for a soft UI cue). */
  onHover?: (i: number) => void;
  /** The opened card has reached the centre and turned edge-on: show its back. */
  onFlipped?: (i: number) => void;
  onSound?: (kind: SceneSound) => void;
  onFrame?: (dealT: number) => void;
}

const N = 52;
const DEALT = 7;
/** Deck positions the seven dealt cards are pulled from (spread across the fan). */
const DEALT_SLOTS = [40, 12, 30, 22, 5, 46, 18];
const TILT = [0.035, -0.03, 0.012, -0.018, 0.022, -0.01, 0.016];
const CAM_Z = 5.6;
/** Card centre spacing on the table, and the distance between the board row and the hand row. */
const STEP = 0.76;
const ROW = 1.12;

/** Where the opened card sits on screen, in CSS pixels: its centre and height. */
export interface ShowcaseFrame {
  cx: number;
  cy: number;
  h: number;
}

/** Seconds for the glide to the centre, and for the quarter turn to edge-on. */
const TRAVEL = 0.5;
const TURN = 0.2;

export class HeroScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 0.1, 80);
  private cards: CardSet;
  private dust: DustSet;
  private dpr = 1;

  private dealtIndex = new Int8Array(N).fill(-1);
  private jitter = new Float32Array(N * 3);
  private layout = { ox: 0, oy: 0, dist: 1, step: STEP };
  /** Screen space taken by the page's text: top and bottom, as fractions of the height. */
  private insets = { top: 0.3, bottom: 0.14 };
  /** Seconds since the deal started. */
  private dealT = 0;

  private time = 0;
  private pointer = new THREE.Vector2();
  private pointerS = new THREE.Vector2();
  private running = false;
  private wantRunning = true;
  private raf = 0;
  private clock = new THREE.Clock(false);

  // Interaction
  private focusIdx = -1;
  /** Per dealt card: 0 on the table … 1 at the centre of the screen. */
  private openS = new Float32Array(DEALT);
  /** Per dealt card: 0 facing the viewer … 1 turned edge-on (its back is about to show). */
  private turnS = new Float32Array(DEALT);
  /** 0 nothing open … 1 a card is open (drives dimming of the rest). */
  private anyOpen = 0;
  private hoverK = -1;
  private hoverS = new Float32Array(DEALT);
  private ndc = new THREE.Vector2();
  private pointerInCanvas = false;
  private raycaster = new THREE.Raycaster();
  private showcase: ShowcaseFrame | null = null;

  // Scratch objects, reused every frame to avoid garbage collection pauses.
  private _m = new THREE.Matrix4();
  private _pa = new THREE.Vector3();
  private _pb = new THREE.Vector3();
  private _pc = new THREE.Vector3();
  private _qa = new THREE.Quaternion();
  private _qb = new THREE.Quaternion();
  private _qc = new THREE.Quaternion();
  private _qd = new THREE.Quaternion();
  private _e = new THREE.Euler();
  private _s = new THREE.Vector3(1, 1, 1);
  private _ct = new THREE.Vector3();
  private _z = new THREE.Vector3(0, 0, 1);
  private _y = new THREE.Vector3(0, 1, 0);

  /** Waits for webfonts (so card faces use Inter Tight), then builds the scene. */
  static async create(opts: HeroSceneOptions): Promise<HeroScene> {
    try {
      await Promise.race([
        Promise.all([document.fonts.load('600 40px "Inter Tight"'), document.fonts.load('500 40px "JetBrains Mono"')]),
        new Promise((r) => setTimeout(r, 1200)),
      ]);
    } catch {
      /* fonts are optional */
    }
    return new HeroScene(opts);
  }

  private constructor(private opts: HeroSceneOptions) {
    const { canvas, lite, background } = opts;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.dpr = Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setClearColor(background, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    const bg = new THREE.Color(background);
    this.scene.background = bg;
    this.scene.fog = new THREE.Fog(bg, 8, 20);
    for (const l of createLights(lite)) this.scene.add(l);

    // Deck order: the 7 dealt cards sit at DEALT_SLOTS, the rest are a seeded shuffle.
    const rest = Array.from({ length: N }, (_, c) => c).filter((c) => !opts.dealt.includes(c));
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
        faces.push(k < opts.faces.length ? PROJECT_FACE + k : opts.dealt[k]);
        this.dealtIndex[i] = k;
      } else faces.push(rest[r++]);
    }
    for (let i = 0; i < N * 3; i++) this.jitter[i] = Math.random() * 2 - 1;

    const caps = this.renderer.capabilities;
    const aniso = Math.min(8, caps.getMaxAnisotropy());
    // The 52 ordinary cards only ever appear small. The seven topic cards fly up to fill the
    // screen, so they get their own sheet: as wide as the GPU allows, up to 900 px per card.
    const atlas = createCardAtlas(lite ? 160 : 240, opts.accent, aniso);
    const faceW = Math.min(lite ? 512 : 900, Math.floor(caps.maxTextureSize / Math.max(1, opts.faces.length)));
    const sheet = createFaceSheet(faceW, opts.accent, aniso, opts.faces.slice(0, DEALT));
    this.cards = createCards(faces, atlas, sheet, Math.max(1, Math.min(DEALT, opts.faces.length)));
    this.scene.add(this.cards.mesh);

    this.dust = createDust(lite ? 140 : 380, new THREE.Color('#d9dbe0'));
    this.dust.uniforms.uBokeh.value = lite ? 0 : 1;
    this.dust.uniforms.uPixelRatio.value = this.dpr;
    this.scene.add(this.dust.points);

    this.resize();
    document.addEventListener('visibilitychange', this.onVisibility);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('click', this.onClick);
    if (opts.staticMode) this.dealT = DEAL.end;
    else this.opts.onSound?.('shuffle');
    this.syncRunning();
    this.frame();
  }

  /* ── Public API ───────────────────────────────────────────────────────── */

  /** Normalised pointer, -1..1 on both axes. Adds a gentle parallax tilt. */
  setPointer(x: number, y: number) {
    this.pointer.set(x, y);
  }

  /** Where the opened card should sit on screen. */
  setShowcase(frame: ShowcaseFrame | null) {
    this.showcase = frame;
    if (!this.running) this.frame();
  }

  /** Gather the cards up and deal again. */
  redeal() {
    if (this.opts.staticMode) return;
    this.focusIdx = -1;
    this.openS.fill(0);
    this.turnS.fill(0);
    this.anyOpen = 0;
    this.dealT = 0;
    this.opts.onSound?.('shuffle');
  }

  /**
   * Open dealt card `i` (0..6): glide to the centre, turn edge-on, then `onFlipped(i)`.
   * Close with -1: the card turns back to face the viewer and returns to the table.
   */
  setFocus(i: number) {
    this.focusIdx = i >= 0 && i < DEALT ? i : -1;
    if (this.focusIdx >= 0) this.setHover(-1);
    if (this.opts.staticMode || !this.running) this.settleNow();
  }

  /**
   * While the HTML card stands in at the centre, switch which 3D card it stands for.
   * Both moves happen out of sight: the old card (edge-on, invisible) goes straight
   * back to its place on the table, which is dimmed, and the new one takes its spot.
   */
  swapFocus(i: number) {
    const prev = this.focusIdx;
    if (prev >= 0) {
      this.openS[prev] = 0;
      this.turnS[prev] = 0;
    }
    this.focusIdx = i;
    this.openS[i] = 1;
    this.turnS[i] = 1;
    if (this.opts.staticMode || !this.running) this.settleNow();
  }

  private settleNow() {
    for (let k = 0; k < DEALT; k++) {
      const on = k === this.focusIdx ? 1 : 0;
      this.openS[k] = on;
      this.turnS[k] = on;
    }
    this.anyOpen = this.focusIdx >= 0 ? 1 : 0;
    this.frame();
    if (this.focusIdx >= 0) this.opts.onFlipped?.(this.focusIdx);
  }

  /** Pause rendering while the page isn't visible. */
  setActive(active: boolean) {
    this.wantRunning = active;
    this.syncRunning();
  }

  /** How much of the screen the page's text covers above and below the table, in CSS px. */
  setInsets(topPx: number, bottomPx: number) {
    const H = this.renderer.domElement.clientHeight || window.innerHeight;
    this.insets = { top: Math.min(0.55, Math.max(0, topPx / H)), bottom: Math.min(0.4, Math.max(0, bottomPx / H)) };
    this.computeLayout();
    if (!this.running) this.frame();
  }

  resize() {
    // Browser zoom changes devicePixelRatio: keep the canvas sharp at every zoom level.
    const dpr = Math.min(window.devicePixelRatio || 1, this.opts.lite ? 1.5 : 2);
    if (dpr !== this.dpr) {
      this.dpr = dpr;
      this.renderer.setPixelRatio(dpr);
      this.dust.uniforms.uPixelRatio.value = dpr;
    }
    const c = this.renderer.domElement;
    const w = c.clientWidth || window.innerWidth;
    const h = c.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.computeLayout();
    if (!this.running) this.frame();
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
    // The deal follows real time even on slow frames; motion smoothing uses a capped step.
    const raw = Math.min(this.clock.getDelta(), 0.25);
    const dt = Math.min(raw, 1 / 20);
    this.time += dt;
    this.pointerS.lerp(this.pointer, 1 - Math.exp(-dt * 3));
    if (this.dealT < DEAL.end) {
      const prev = this.dealT;
      this.dealT = Math.min(DEAL.end, this.dealT + raw);
      const crossed = (at: number) => prev < at && this.dealT >= at;
      for (const w of DEAL.deal) if (crossed(w[0] + 0.02)) this.opts.onSound?.('deal');
      for (const w of DEAL.flip) if (w && crossed(w[0] + 0.05)) this.opts.onSound?.('flip');
    }
    const kh = 1 - Math.exp(-dt * 12);
    for (let k = 0; k < DEALT; k++) {
      this.hoverS[k] += ((k === this.hoverK ? 1 : 0) - this.hoverS[k]) * kh;
      // Open: glide in, then turn. Close: turn back, then glide home. Fixed speeds, so timing is predictable.
      if (k === this.focusIdx) {
        if (this.openS[k] < 1) this.openS[k] = Math.min(1, this.openS[k] + dt / TRAVEL);
        else if (this.turnS[k] < 1) {
          this.turnS[k] = Math.min(1, this.turnS[k] + dt / TURN);
          if (this.turnS[k] === 1) this.opts.onFlipped?.(k);
        }
      } else if (this.turnS[k] > 0) this.turnS[k] = Math.max(0, this.turnS[k] - dt / TURN);
      else if (this.openS[k] > 0) this.openS[k] = Math.max(0, this.openS[k] - dt / TRAVEL);
    }
    const da = (this.focusIdx >= 0 ? 1 : 0) - this.anyOpen;
    if (da) this.anyOpen += Math.sign(da) * Math.min(Math.abs(da), dt / 0.45);
    if (this.pointerInCanvas) this.pick();
    this.frame();
  };

  /* ── Picking ──────────────────────────────────────────────────────────── */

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
    this.opts.onCardClick?.(this.hit());
  };

  /** The dealt card under the pointer, or -1. */
  private hit(): number {
    this.raycaster.setFromCamera(this.ndc, this.camera);
    // Instance matrices change every frame, so the cached bounding sphere would be stale.
    this.cards.mesh.boundingSphere = null;
    const h = this.raycaster.intersectObject(this.cards.mesh, false)[0];
    const k = h?.instanceId !== undefined ? this.dealtIndex[h.instanceId] : -1;
    return k >= 0 && this.dealT >= DEAL.deal[k][1] ? k : -1;
  }

  private pick() {
    const over = this.hit();
    this.setHover(this.focusIdx >= 0 ? -1 : over);
    this.renderer.domElement.style.cursor = over >= 0 && over !== this.focusIdx ? 'pointer' : '';
  }

  private setHover(k: number) {
    if (k === this.hoverK) return;
    this.hoverK = k;
    this.opts.onHover?.(k);
    if (this.opts.staticMode) {
      this.hoverS.fill(0);
      if (k >= 0) this.hoverS[k] = 1;
      this.frame();
    }
  }

  private frame() {
    this.updateCamera();
    this.updateCards(this.time);
    const du = this.dust.uniforms;
    du.uTime.value = this.time;
    du.uFocus.value = this.camera.position.distanceTo(this._ct);
    du.uOpacity.value = 1 - 0.5 * easeInOut(this.anyOpen);
    this.renderer.render(this.scene, this.camera);
    this.opts.onFrame?.(this.dealT);
  }

  /* ── Layout & camera ──────────────────────────────────────────────────── */

  /**
   * Fit the table into the space the page leaves free: the board row on top, your
   * hand below it (like sitting at a poker table), centred between the name block
   * and the dock. The camera backs off until both rows fit the width AND the height,
   * so any window size or browser zoom level works.
   */
  private computeLayout() {
    const aspect = this.camera.aspect;
    const step = aspect < 0.95 ? 0.74 : STEP;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const hh = CAM_Z * tanHalf; // visible half-height at the table, before backing off
    const hw = hh * aspect;
    const { top, bottom } = this.insets;
    const band = Math.max(0.3, 1 - top - bottom);
    const halfW = 2 * step + CARD.w / 2 + 0.08;
    const spanH = ROW + CARD.h + 0.16; // both rows, plus room for the hover lift
    const dist = Math.max(1, halfW / (0.94 * hw), spanH / (0.94 * band * 2 * hh));
    const centre = 1 - 2 * (top + band / 2); // band centre in NDC (+1 = top of screen)
    this.layout = { ox: 0, oy: -0.06 + centre * hh * dist, dist, step };
    // Fog starts just behind the table, wherever the camera ended up.
    const fog = this.scene.fog as THREE.Fog;
    fog.near = CAM_Z * dist + 1.5;
    fog.far = fog.near + 12;
  }

  private updateCamera() {
    const target = this._ct.set(0, -0.06, 0);
    const par = 1 - 0.85 * easeInOut(this.anyOpen);
    this.camera.position.set(this.pointerS.x * 0.22 * par, this.pointerS.y * 0.14 * par, CAM_Z * this.layout.dist);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
  }

  /* ── Card poses ───────────────────────────────────────────────────────── */

  private stackPose(i: number, t: number, outP: THREE.Vector3, outQ: THREE.Quaternion) {
    const { ox, oy } = this.layout;
    this._e.set(-0.32 + Math.sin(t * 0.21) * 0.08 - this.pointerS.y * 0.22, Math.PI + Math.sin(t * 0.27) * 0.62 + this.pointerS.x * 0.35, 0.12, 'XYZ');
    outQ.setFromEuler(this._e);
    const j = i * 3;
    outP.set(this.jitter[j] * 0.008, this.jitter[j + 1] * 0.008, (i - 25.5) * 0.0055).applyQuaternion(outQ);
    outP.x += ox;
    outP.y += oy + 0.9 + Math.sin(t * 0.8) * 0.04;
    this._qd.setFromAxisAngle(this._z, this.jitter[j + 2] * 0.012);
    outQ.multiply(this._qd);
  }

  private fanAngle(i: number) {
    return ((i / (N - 1)) * 2 - 1) * 0.95;
  }

  private fanPose(i: number, outP: THREE.Vector3, outQ: THREE.Quaternion) {
    const { ox, oy } = this.layout;
    const a = this.fanAngle(i);
    const R = 2.3;
    outP.set(ox + Math.sin(a) * R, oy + 0.95 - R + Math.cos(a) * R, -1.4 + i * 0.003);
    this._e.set(0, Math.PI, -a, 'ZYX'); // face down, leaning along the arc
    outQ.setFromEuler(this._e);
  }

  /** Where dealt card k rests: the board (flop, turn, river) on top, the two-card hand below. */
  private tablePose(k: number): { x: number; y: number; z: number; rz: number } {
    const { ox, oy, step } = this.layout;
    if (k < 2) return { x: ox + (k === 0 ? -0.5 : 0.5) * step, y: oy - ROW / 2, z: 0.05, rz: TILT[k] };
    return { x: ox + (k - 4) * step, y: oy + ROW / 2, z: 0, rz: TILT[k] };
  }

  /**
   * The opened card's pose: at the showcase spot, facing the camera, turned
   * `turn` × 90° about its vertical axis. Built in camera space, so it can't clip,
   * and it lines up exactly with the HTML card that takes over.
   */
  private showcasePose(turn: number, outP: THREE.Vector3, outQ: THREE.Quaternion) {
    const c = this.renderer.domElement;
    const W = c.clientWidth || window.innerWidth;
    const H = c.clientHeight || window.innerHeight;
    const f = this.showcase ?? { cx: W / 2, cy: H / 2, h: H * 0.8 };
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const D = CARD.h / (2 * tanHalf * (f.h / H));
    const halfH = D * tanHalf;
    outP.set(((f.cx / W) * 2 - 1) * halfH * this.camera.aspect, -((f.cy / H) * 2 - 1) * halfH, -D).applyMatrix4(this.camera.matrixWorld);
    outQ.copy(this.camera.quaternion);
    this._qd.setFromAxisAngle(this._y, turn * (Math.PI / 2));
    outQ.multiply(this._qd);
  }

  private updateCards(t: number) {
    const mesh = this.cards.mesh;
    const dim = this.cards.dim.array as Float32Array;
    const dt = this.dealT;
    const fan = seg(dt, ...DEAL.fan);
    const away = smooth(seg(dt, ...DEAL.undealtAway));
    const open = easeInOut(this.anyOpen);
    for (let i = 0; i < N; i++) {
      const k = this.dealtIndex[i];
      const pos = this._pa;
      const q = this._qa;
      let dimV = open;
      if (k >= 0 && dt >= DEAL.deal[k][0]) {
        // Arc from the fan to the table. Hand cards land face up; board cards land face down, then turn over.
        this.fanPose(i, this._pb, this._qb);
        const e = easeInOut(seg(dt, ...DEAL.deal[k]));
        const d = this.tablePose(k);
        const fw = DEAL.flip[k];
        const fl = fw ? easeInOut(seg(dt, ...fw)) : 1;
        const ryEnd = k < 2 ? 0 : Math.PI * (1 - fl);
        const h = this.hoverS[k];
        pos.set(lerp(this._pb.x, d.x, e), lerp(this._pb.y, d.y, e), lerp(this._pb.z, d.z, e));
        pos.z += Math.sin(Math.PI * e) * 0.9 + Math.sin(Math.PI * fl) * 0.4 + h * 0.16;
        pos.y += Math.sin(Math.PI * e) * 0.15 + Math.sin(t * 0.9 + k) * 0.01 * e + h * 0.07;
        this._e.set(-h * 0.06, lerp(Math.PI, ryEnd, e), lerp(-this.fanAngle(i), d.rz * (1 - h), e), 'ZYX');
        q.setFromEuler(this._e);

        const o = easeInOut(this.openS[k]);
        if (o > 0) {
          // Lift toward the viewer on a gentle arc into the showcase spot, then turn edge-on.
          this.showcasePose(this.turnS[k] * this.turnS[k], this._pc, this._qc);
          pos.lerp(this._pc, o);
          pos.z += Math.sin(Math.PI * o) * 0.3;
          q.slerp(this._qc, o);
        }
        // The rest dim and sink back while a card is open, so the opened one stands alone.
        dimV = open * (1 - o);
        pos.z -= dimV * 3.2;
        pos.y -= dimV * 0.45;
      } else {
        const sf = smooth(clamp01(fan * 1.3 - (i / N) * 0.3));
        this.stackPose(i, t, pos, q);
        if (sf > 0) {
          this.fanPose(i, this._pb, this._qb);
          pos.lerp(this._pb, sf);
          q.slerp(this._qb, sf);
        }
        if (k < 0 && away > 0) {
          // The rest of the deck sinks away once the deal is done.
          pos.y -= away * 3.4;
          pos.z -= away * 1.6;
          pos.x *= 1 + away * 0.3;
          this._qd.setFromAxisAngle(this._pc.set(1, 0, 0), away * 0.9);
          q.premultiply(this._qd);
        }
      }
      dim[i] = dimV;
      // Once the leftover deck has sunk out of the shot, stop drawing it.
      this._s.setScalar(k < 0 && away >= 1 ? 0 : 1);
      this._m.compose(pos, q, this._s);
      mesh.setMatrixAt(i, this._m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.cards.dim.needsUpdate = true;
  }
}
