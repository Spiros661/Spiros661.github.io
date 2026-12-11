/** Easing helpers and the deal timeline (seconds after the scene loads). */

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
