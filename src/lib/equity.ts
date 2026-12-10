/**
 * Texas Hold'em hand evaluator + Monte Carlo equity.
 *
 * Cards are integers 0..51:  card = rank * 4 + suit
 *   rank 0..12 → 2,3,4,5,6,7,8,9,T,J,Q,K,A
 *   suit 0..3  → clubs, diamonds, hearts, spades
 *
 * `evaluate` returns a single comparable integer: higher = better hand.
 *   bits 20..23: category (0 high card … 8 straight flush)
 *   bits  0..19: up to five 4-bit tiebreak ranks, most significant first.
 */

export type Card = number;
export type Rng = () => number;

export const RANKS = '23456789TJQKA';
export const SUITS = 'cdhs';
/** U+FE0E forces text (not emoji) presentation of the suit glyphs. */
export const SUIT_GLYPH = ['♣︎', '♦︎', '♥︎', '♠︎'];
const SUIT_NAME = ['clubs', 'diamonds', 'hearts', 'spades'];
const RANK_NAME = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King', 'Ace'];

export const rankOf = (c: Card) => c >> 2;
export const suitOf = (c: Card) => c & 3;
export const isRed = (c: Card) => (c & 3) === 1 || (c & 3) === 2;

export function parseCard(s: string): Card {
  const r = RANKS.indexOf(s[0]?.toUpperCase() ?? '');
  const su = SUITS.indexOf(s[1]?.toLowerCase() ?? '');
  if (r < 0 || su < 0 || s.length !== 2) throw new Error(`Bad card "${s}" (use e.g. "As", "Td", "7c")`);
  return r * 4 + su;
}

export const rankLabel = (c: Card) => (rankOf(c) === 8 ? '10' : RANKS[rankOf(c)]);
export const cardLabel = (c: Card) => rankLabel(c) + SUIT_GLYPH[suitOf(c)];
export const cardName = (c: Card) => `${RANK_NAME[rankOf(c)]} of ${SUIT_NAME[suitOf(c)]}`;

/** Small, fast, seedable PRNG so simulations are reproducible. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── Evaluator ──────────────────────────────────────────────────────────── */

const counts = new Uint8Array(13);
const suitMask = new Uint16Array(4);

function popcount(m: number): number {
  let c = 0;
  while (m) {
    m &= m - 1;
    c++;
  }
  return c;
}

/** Highest rank of a 5-in-a-row inside a 13-bit rank mask, or -1. Handles the A-2-3-4-5 wheel. */
function straightHigh(mask: number): number {
  for (let hi = 12; hi >= 4; hi--) {
    const m = 0x1f << (hi - 4);
    if ((mask & m) === m) return hi;
  }
  if ((mask & 0x100f) === 0x100f) return 3; // A,2,3,4,5 → five-high
  return -1;
}

/** Packs the top `n` ranks present in `mask` into 4-bit nibbles (highest first). */
function topRanks(mask: number, n: number): number {
  let out = 0;
  for (let r = 12; r >= 0 && n > 0; r--) {
    if (mask & (1 << r)) {
      out = (out << 4) | r;
      n--;
    }
  }
  return out << (4 * n); // keep alignment if fewer ranks exist
}

export function evaluate(cards: ArrayLike<Card>, n = cards.length): number {
  counts.fill(0);
  suitMask.fill(0);
  let rankMask = 0;
  for (let i = 0; i < n; i++) {
    const c = cards[i];
    const r = c >> 2;
    counts[r]++;
    suitMask[c & 3] |= 1 << r;
    rankMask |= 1 << r;
  }

  let flush = 0;
  for (let s = 0; s < 4; s++) {
    if (popcount(suitMask[s]) >= 5) {
      flush = suitMask[s];
      break;
    }
  }
  if (flush) {
    const sf = straightHigh(flush);
    if (sf >= 0) return (8 << 20) | sf;
  }

  let quad = -1, t1 = -1, t2 = -1, p1 = -1, p2 = -1;
  for (let r = 12; r >= 0; r--) {
    const k = counts[r];
    if (k === 4) quad = r;
    else if (k === 3) {
      if (t1 < 0) t1 = r;
      else if (t2 < 0) t2 = r;
    } else if (k === 2) {
      if (p1 < 0) p1 = r;
      else if (p2 < 0) p2 = r;
    }
  }

  if (quad >= 0) return (7 << 20) | (quad << 4) | topRanks(rankMask & ~(1 << quad), 1);
  if (t1 >= 0 && (t2 >= 0 || p1 >= 0)) return (6 << 20) | (t1 << 4) | Math.max(t2, p1);
  if (flush) return (5 << 20) | topRanks(flush, 5);
  const st = straightHigh(rankMask);
  if (st >= 0) return (4 << 20) | st;
  if (t1 >= 0) return (3 << 20) | (t1 << 8) | topRanks(rankMask & ~(1 << t1), 2);
  if (p2 >= 0) return (2 << 20) | (p1 << 8) | (p2 << 4) | topRanks(rankMask & ~(1 << p1) & ~(1 << p2), 1);
  if (p1 >= 0) return (1 << 20) | (p1 << 12) | topRanks(rankMask & ~(1 << p1), 3);
  return topRanks(rankMask, 5);
}

/* ── Monte Carlo ────────────────────────────────────────────────────────── */

/**
 * Builds a function that runs ONE random trial and returns each player's share of the pot
 * (1 for an outright win, 1/k for a k-way tie, 0 for a loss).
 *
 * players: known 2-card hands, or `null` for "a uniformly random hand".
 * board:   0-5 known community cards.
 */
export function createTrial(players: (Card[] | null)[], board: Card[], rng: Rng): () => Float64Array {
  const used = new Uint8Array(52);
  for (const h of players) if (h) for (const c of h) markUsed(used, c);
  for (const c of board) markUsed(used, c);

  const deck: Card[] = [];
  for (let c = 0; c < 52; c++) if (!used[c]) deck.push(c);

  const np = players.length;
  const randomPlayers = players.filter((p) => !p).length;
  const need = 5 - board.length + 2 * randomPlayers;
  if (need > deck.length) throw new Error('Not enough cards left in the deck');

  const seven = players.map(() => new Uint8Array(7));
  const scores = new Int32Array(np);
  const shares = new Float64Array(np);

  return () => {
    // Partial Fisher–Yates: shuffle only the `need` cards we actually draw.
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(rng() * (deck.length - i));
      const t = deck[i];
      deck[i] = deck[j];
      deck[j] = t;
    }
    let k = 0;
    // Shared board: known cards first, then drawn.
    for (let p = 0; p < np; p++) {
      const h = seven[p];
      for (let b = 0; b < board.length; b++) h[2 + b] = board[b];
    }
    for (let b = board.length; b < 5; b++) {
      const c = deck[k++];
      for (let p = 0; p < np; p++) seven[p][2 + b] = c;
    }
    let best = -1;
    let nBest = 0;
    for (let p = 0; p < np; p++) {
      const h = seven[p];
      const known = players[p];
      if (known) {
        h[0] = known[0];
        h[1] = known[1];
      } else {
        h[0] = deck[k++];
        h[1] = deck[k++];
      }
      const s = evaluate(h, 7);
      scores[p] = s;
      if (s > best) {
        best = s;
        nBest = 1;
      } else if (s === best) nBest++;
    }
    for (let p = 0; p < np; p++) shares[p] = scores[p] === best ? 1 / nBest : 0;
    return shares;
  };
}

function markUsed(used: Uint8Array, c: Card) {
  if (used[c]) throw new Error('Duplicate card in input');
  used[c] = 1;
}

/** Average pot share for every player over `trials` random run-outs. */
export function simulateEquity(players: (Card[] | null)[], board: Card[], trials: number, rng: Rng): number[] {
  const trial = createTrial(players, board, rng);
  const sum = new Float64Array(players.length);
  for (let t = 0; t < trials; t++) {
    const s = trial();
    for (let p = 0; p < s.length; p++) sum[p] += s[p];
  }
  return Array.from(sum, (v) => v / trials);
}

/**
 * Runs `paths` independent simulations of `trialsPerPath` trials each, and records the
 * hero's running equity estimate at `samples` checkpoints. Checkpoints are spaced
 * quadratically (n ∝ s²) so the plot's x-axis is ∝ √n and the 1/√n funnel looks linear-ish.
 */
export function convergencePaths(
  hero: Card[],
  board: Card[],
  paths: number,
  trialsPerPath: number,
  samples: number,
  rng: Rng,
): { estimates: Float32Array; checkpoints: Int32Array } {
  const checkpoints = new Int32Array(samples);
  for (let s = 0; s < samples; s++) {
    const f = s / (samples - 1);
    checkpoints[s] = Math.max(1, Math.round(trialsPerPath * f * f));
  }
  const estimates = new Float32Array(paths * samples);
  for (let p = 0; p < paths; p++) {
    const trial = createTrial([hero, null], board, rng);
    let sum = 0;
    let n = 0;
    for (let s = 0; s < samples; s++) {
      while (n < checkpoints[s]) {
        sum += trial()[0];
        n++;
      }
      estimates[p * samples + s] = sum / n;
    }
  }
  return { estimates, checkpoints };
}
