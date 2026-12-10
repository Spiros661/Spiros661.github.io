/**
 * The hero's scroll timeline, in one place.
 * `p` is scroll progress through the hero: 0 = top of page, 1 = hero fully scrolled.
 * Both the WebGL scene and the DOM overlay read these windows, so they never drift apart.
 */

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** 0→1 as p moves from a to b. */
export const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
export const smooth = (x: number) => x * x * (3 - 2 * x);
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type Span = readonly [number, number];

/**
 * The deal runs on a clock (seconds after the scene loads), not on scroll,
 * so the board is on screen within ~2 s of opening the page.
 */
export const DEAL = {
  fan: [0.0, 0.5] as Span,
  /** Deal windows in order: hole, hole, flop ×3, turn, river. */
  deal: [
    [0.5, 0.9],
    [0.62, 1.02],
    [0.95, 1.35],
    [1.05, 1.45],
    [1.15, 1.55],
    [2.3, 2.7],
    [2.6, 3.0],
  ] as Span[],
  /** Board cards land face-down, then turn over (the flop one after another). Index = deal order. */
  flip: [null, null, [1.45, 1.8], [1.6, 1.95], [1.75, 2.1], [2.65, 2.95], [2.95, 3.25]] as (Span | null)[],
  undealtAway: [3.0, 3.6] as Span,
  /** The "royal flush" label lights up once the third flop card has turned. */
  handIn: 2.1,
  /** Fully dealt. */
  end: 3.6,
} as const;

/** Scroll timeline: p = 0 at the top of the page, 1 when the hero has scrolled past. */
export const TL = {
  /** The board is on screen and clickable while p is inside this window. */
  interactive: [0, 0.12] as Span,

  // Act 2: cards dissolve → particles → convergence plot
  dissolve: [0.14, 0.26] as Span,
  particlesIn: [0.14, 0.2] as Span,
  morph: [0.17, 0.42] as Span,

  // Act 3: plot flattens into a grid floor, camera tilts down
  flatten: [0.6, 0.8] as Span,
  grid: [0.62, 0.85] as Span,
  particlesOut: [0.85, 1.0] as Span,

  // Overlay panels
  ui: {
    title: [0.1, 0.15] as Span, // fades OUT
    hint: [0.0, 0.04] as Span, // fades OUT
    boardOut: [0.11, 0.15] as Span,
    simIn: [0.24, 0.28] as Span,
    simOut: [0.48, 0.52] as Span,
    floorIn: [0.72, 0.85] as Span,
  },
  /** Reduced motion: the dealt board, still. */
  staticFrame: 0,
} as const;

/** Simulation sizes. Mobile ("lite") gets roughly a quarter of the particles. */
export const SIM = {
  seed: 20261210,
  trials: 8000,
  truthTrials: 40000,
  desktop: { paths: 48, trialsPerPath: 900, samples: 200, truthParticles: 360, dust: 420 },
  lite: { paths: 24, trialsPerPath: 600, samples: 110, truthParticles: 160, dust: 140 },
} as const;
