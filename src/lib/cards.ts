/**
 * Playing-card helpers.
 *
 * Cards are integers 0..51:  card = rank * 4 + suit
 *   rank 0..12 → 2,3,4,5,6,7,8,9,T,J,Q,K,A
 *   suit 0..3  → clubs, diamonds, hearts, spades
 */
export type Card = number;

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
