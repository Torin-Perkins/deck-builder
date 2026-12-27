import { COLORS, countsAsLand, isBasic, isLand, isLandMdfc, primaryType, ROLES, type Card, type CardType, type Color, type Deck, type Entry, type Role } from './types';
import { INTERACTION, ROLE_INFO, rolesOf } from './roles';

export const deckIdentity = (deck: Deck): Color[] =>
  COLORS.filter((c) => deck.commanders.some((card) => card.identity.includes(c)));

export const totalCards = (deck: Deck) =>
  deck.commanders.length + deck.entries.reduce((n, e) => n + e.qty, 0);

export function pips(cost: string): Record<Color, number> {
  const out = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  for (const [, symbol] of cost.matchAll(/\{([^}]+)\}/g)) {
    const parts = symbol.split('/');
    if (parts.includes('P')) continue; // payable with life
    const colors = COLORS.filter((c) => parts.includes(c));
    // A hybrid symbol is half a demand on each side; {2/W} is half a demand on W.
    for (const c of colors) out[c] += 1 / parts.length;
  }
  return out;
}

export interface RoleCount { role: Role; count: number; min: number; max: number; entries: Entry[] }
export interface Stats {
  total: number;
  /** Lands, including spells with a land on the back. */
  lands: number;
  mdfcs: number;
  averageMv: number;
  curve: { mv: number; label: string; cards: Card[] }[];
  types: Partial<Record<CardType, number>>;
  roles: RoleCount[];
  interaction: { count: number; min: number; max: number };
  gameChangers: Card[];
  price: number;
  issues: string[];
}

export function analyze(deck: Deck): Stats {
  const identity = deckIdentity(deck);
  const all: Entry[] = [...deck.commanders.map((card) => ({ card, qty: 1 })), ...deck.entries];
  const spells = all.filter((e) => !isLand(e.card));
  const count = (list: Entry[]) => list.reduce((n, e) => n + e.qty, 0);
  const spellCount = count(spells);

  const curve = Array.from({ length: 8 }, (_, mv) => ({
    mv,
    label: mv === 7 ? '7+' : String(mv),
    cards: spells
      .filter((e) => Math.min(7, Math.floor(e.card.cmc)) === mv)
      .flatMap((e) => Array<Card>(e.qty).fill(e.card)),
  }));

  const types: Stats['types'] = {};
  for (const e of all) types[primaryType(e.card)] = (types[primaryType(e.card)] ?? 0) + e.qty;

  const withRoles = all.map((e) => ({ e, roles: rolesOf(e) }));
  const roles = ROLES.map((role) => {
    const entries = withRoles.filter((x) => x.roles.includes(role)).map((x) => x.e);
    const info = ROLE_INFO[role];
    const min = deck.targets[role] ?? info.min;
    return { role, count: count(entries), min, max: Math.max(info.max, min), entries };
  });
  // Count each card once even when it is, say, both removal and a wipe.
  const interaction = count(
    withRoles.filter((x) => x.roles.some((r) => INTERACTION.includes(r))).map((x) => x.e),
  );

  return {
    total: totalCards(deck),
    lands: count(all.filter((e) => countsAsLand(e.card))),
    mdfcs: count(all.filter((e) => isLandMdfc(e.card))),
    averageMv: spellCount ? spells.reduce((n, e) => n + e.card.cmc * e.qty, 0) / spellCount : 0,
    curve,
    types,
    roles,
    interaction: { count: interaction, min: 12, max: 20 },
    gameChangers: all.filter((e) => e.card.gameChanger).map((e) => e.card),
    price: all.reduce((n, e) => n + (e.card.price ?? 0) * e.qty, 0),
    issues: findIssues(deck, identity),
  };
}

const NUMBER_WORDS: Record<string, number> = { seven: 7, nine: 9 };
export function copyLimit(card: Card): number {
  if (isBasic(card) || /a deck can have any number of cards named/i.test(card.text)) return Infinity;
  const upTo = /a deck can have up to (\w+) cards named/i.exec(card.text);
  return upTo ? NUMBER_WORDS[upTo[1].toLowerCase()] ?? 1 : 1;
}

export const fitsIdentity = (card: Card, identity: Color[]) => card.identity.every((c) => identity.includes(c));

function findIssues(deck: Deck, identity: Color[]): string[] {
  const issues: string[] = [];
  for (const c of deck.commanders) if (!c.legal) issues.push(`${c.name} is not legal in Commander.`);
  for (const { card, qty } of deck.entries) {
    if (!card.legal) issues.push(`${card.name} is not legal in Commander.`);
    if (!fitsIdentity(card, identity)) issues.push(`${card.name} is outside your commander's color identity.`);
    if (qty > copyLimit(card)) issues.push(`You can run only ${copyLimit(card)} of ${card.name}.`);
    if (deck.commanders.some((c) => c.id === card.id)) issues.push(`${card.name} is also your commander.`);
  }
  if (deck.commanders.length === 2 && !canPair(deck.commanders[0], deck.commanders[1])) {
    issues.push(`${deck.commanders[0].name} and ${deck.commanders[1].name} can't share the command zone.`);
  }
  return issues;
}

export function canBeCommander(card: Card): boolean {
  const type = card.typeLine.split(' // ')[0];
  return (
    /can be your commander/i.test(card.text) ||
    (/Legendary/.test(type) && (/Creature|Background/.test(type) || /Vehicle|Spacecraft/.test(type)))
  );
}

export function canPair(a: Card, b: Card): boolean {
  const partnerWith = (x: Card, y: Card) =>
    new RegExp(`partner with ${y.name.split(' // ')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(x.text);
  // Plain "Partner", or a named variant such as "Partner—Survivors" that both must share.
  const partnerKind = (x: Card) => /^partner(?! with)(?:\s*[—–-]\s*([^(\n]+?))?\s*(?:\(|$)/im.exec(x.text);
  const pa = partnerKind(a);
  const pb = partnerKind(b);
  const friends = (x: Card) => /friends forever/i.test(x.text);
  const background = (x: Card, y: Card) => /choose a background/i.test(x.text) && /Background/.test(y.typeLine);
  const doctor = (x: Card, y: Card) => /doctor's companion/i.test(x.text) && /Time Lord Doctor/.test(y.typeLine);
  return (
    partnerWith(a, b) || partnerWith(b, a) ||
    (!!pa && !!pb && (pa[1] ?? '').toLowerCase() === (pb[1] ?? '').toLowerCase()) ||
    (friends(a) && friends(b)) ||
    background(a, b) || background(b, a) || doctor(a, b) || doctor(b, a)
  );
}
export const mayPair = (c: Card) =>
  /^partner|friends forever|choose a background|doctor's companion/im.test(c.text) || /Background|Time Lord Doctor/.test(c.typeLine);
