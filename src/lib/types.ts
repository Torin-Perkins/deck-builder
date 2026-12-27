export const COLORS = ['W', 'U', 'B', 'R', 'G'] as const;
export type Color = (typeof COLORS)[number];

/** The slice of a Scryfall card this app needs. Small enough to keep in localStorage. */
export interface Card {
  id: string;
  name: string;
  manaCost: string;
  cmc: number;
  typeLine: string;
  text: string;
  identity: Color[];
  colors: Color[];
  produces: string[];
  keywords: string[];
  image: string;
  backImage?: string;
  art: string;
  rank?: number;
  price?: number;
  legal: boolean;
  gameChanger: boolean;
  url: string;
}

export const ROLES = [
  'ramp', 'draw', 'removal', 'wipe', 'counter', 'protection',
  'tutor', 'recursion', 'gravehate', 'finisher',
] as const;
export type Role = (typeof ROLES)[number];

export interface Entry {
  card: Card;
  qty: number;
  /** Set only when the player corrects the detected roles. */
  roles?: Role[];
}

export interface Deck {
  id: string;
  name: string;
  commanders: Card[];
  entries: Entry[];
  /** Player overrides of the default minimum for each role. */
  targets: Partial<Record<Role, number>>;
  updated: number;
}

export const frontName = (name: string) => name.split(' // ')[0];
export const nameKey = (name: string) => frontName(name).trim().toLowerCase();
const frontType = (c: Card) => c.typeLine.split(' // ')[0];
export const isLand = (c: Card) => /\bLand\b/.test(frontType(c));
export const isBasic = (c: Card) => /^Basic\b/.test(c.typeLine);

/**
 * A modal double-faced spell with a land on the back, playable as a land from hand.
 * Cards that only transform into a land say so in their text, and don't count.
 */
export const isLandMdfc = (c: Card) =>
  !isLand(c) && /\/\/.*\bLand\b/.test(c.typeLine) && !/transform/i.test(c.text);
export const countsAsLand = (c: Card) => isLand(c) || isLandMdfc(c);

export const TYPES = [
  'Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land',
] as const;
export type CardType = (typeof TYPES)[number] | 'Other';
export function primaryType(c: Card): CardType {
  if (isLand(c)) return 'Land';
  return TYPES.find((t) => frontType(c).includes(t)) ?? 'Other';
}
