import { deckIdentity, pips } from './analysis';
import { rolesOf } from './roles';
import { isBasic, isLand, type Card, type Color, type Deck } from './types';

export const BASICS: Record<Color | 'C', string> = {
  W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest', C: 'Wastes',
};

const NONLAND_SLOTS = 62;

export interface LandPlan {
  recommended: number;
  current: number;
  averageMv: number;
  cheap: number;
  /** True while the deck is too small to measure, so typical values stand in. */
  estimated: boolean;
}

/**
 * Frank Karsten's 99-card regression:
 * lands = 31.42 + 3.13 x average mana value - 0.28 x cheap ramp and draw.
 */
export function planLands(deck: Deck): LandPlan {
  const spells = [...deck.commanders.map((card) => ({ card, qty: 1 })), ...deck.entries].filter((e) => !isLand(e.card));
  const n = spells.reduce((s, e) => s + e.qty, 0);
  const estimated = n < 25;
  const averageMv = estimated ? 3 : spells.reduce((s, e) => s + e.card.cmc * e.qty, 0) / n;
  const cheapNow = spells
    .filter((e) => e.card.cmc <= 2 && rolesOf(e).some((r) => r === 'ramp' || r === 'draw'))
    .reduce((s, e) => s + e.qty, 0);
  // Project a part-built deck to full size so the advice does not lurch as cards go in.
  const cheap = estimated ? 10 : Math.round(cheapNow * Math.max(1, NONLAND_SLOTS / n));
  // A spell with a land on its back is part of a land.
  const mdfc = spells.filter((e) => /\/\/.*\bLand\b/.test(e.card.typeLine)).reduce((s, e) => s + e.qty, 0);
  const raw = 31.42 + 3.13 * averageMv - 0.28 * cheap - 0.5 * mdfc;
  return {
    recommended: Math.min(43, Math.max(30, Math.round(raw))),
    current: deck.entries.filter((e) => isLand(e.card)).reduce((s, e) => s + e.qty, 0),
    averageMv, cheap, estimated,
  };
}

/** Colors a card can make within this identity, including what a fetch land can find. */
export function sourcesOf(card: Card, identity: Color[]): Color[] {
  const text = card.text.toLowerCase();
  if (isLand(card)) {
    const fetch = /search your library for (.+?) cards?\b/.exec(text)?.[1];
    if (fetch) {
      const named = identity.filter((c) => fetch.includes(BASICS[c].toLowerCase()));
      if (named.length) return named;
      if (/basic land|land/.test(fetch)) return identity;
    }
  }
  return identity.filter((c) => card.produces.includes(c));
}

// Sources needed in 99 cards to cast on curve about 90% of the time, by pips then generic mana.
// Rounded from Karsten's colored-source tables.
const NEEDED: Record<number, number[]> = {
  1: [19, 19, 18, 16, 15, 14],
  2: [30, 28, 26, 23, 22, 20],
  3: [36, 33, 30, 28, 26, 25],
};

export interface ColorNeed { color: Color; pips: number; lands: number; other: number; needed: number; driver?: Card }

export function colorNeeds(deck: Deck): ColorNeed[] {
  const identity = deckIdentity(deck);
  const spells = [...deck.commanders.map((card) => ({ card, qty: 1 })), ...deck.entries].filter((e) => !isLand(e.card));
  return identity.map((color) => {
    let total = 0;
    let needed = 0;
    let driver: Card | undefined;
    for (const { card, qty } of spells) {
      const p = pips(card.manaCost)[color];
      total += p * qty;
      const whole = Math.min(3, Math.floor(p));
      if (!whole) continue;
      const need = NEEDED[whole][Math.min(5, Math.max(0, Math.round(card.cmc) - whole))];
      if (need > needed) [needed, driver] = [need, card];
    }
    const tally = (land: boolean) =>
      deck.entries
        .filter((e) => isLand(e.card) === land && sourcesOf(e.card, identity).includes(color))
        .reduce((s, e) => s + e.qty, 0);
    return { color, pips: total, lands: tally(true), other: tally(false), needed, driver };
  });
}

/** How many of each basic to run so total lands reach `target`, topping up the shortest color each time. */
export function splitBasics(deck: Deck, target: number): Partial<Record<Color | 'C', number>> {
  const identity = deckIdentity(deck);
  const nonbasic = deck.entries.filter((e) => isLand(e.card) && !isBasic(e.card));
  const slots = Math.max(0, target - nonbasic.reduce((s, e) => s + e.qty, 0));
  if (!identity.length) return slots ? { C: slots } : {};
  const needs = colorNeeds(deck);
  const totalPips = needs.reduce((s, n) => s + n.pips, 0);
  const have = Object.fromEntries(
    identity.map((c) => [c, nonbasic.filter((e) => sourcesOf(e.card, identity).includes(c)).reduce((s, e) => s + e.qty, 0)]),
  ) as Record<Color, number>;
  // A color with few pips still gets a small share.
  const weight = (c: Color) => (totalPips ? Math.max(0.08, needs.find((n) => n.color === c)!.pips / totalPips) : 1);
  const out: Partial<Record<Color | 'C', number>> = {};
  for (let i = 0; i < slots; i++) {
    const pick = identity.reduce((best, c) => (have[c] / weight(c) < have[best] / weight(best) ? c : best));
    have[pick]++;
    out[pick] = (out[pick] ?? 0) + 1;
  }
  return out;
}

export const entersTapped = (card: Card) => /enters tapped(?! unless)/i.test(card.text) && !/you may pay/i.test(card.text);
