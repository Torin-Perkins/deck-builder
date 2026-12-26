import { describe, expect, it } from 'vitest';
import { analyze, canPair, copyLimit, pips } from './analysis';
import { formatDecklist, parseDecklist } from './decklist';
import { parsePage, slugify } from './edhrec';
import { colorNeeds, planLands, sourcesOf, splitBasics } from './lands';
import { detectRoles } from './roles';
import { toCard } from './scryfall';
import type { Card, Deck, Role } from './types';

const card = (o: Partial<Card>): Card => ({
  id: o.name ?? 'x', name: 'X', manaCost: '', cmc: 0, typeLine: 'Instant', text: '', identity: [], colors: [],
  produces: [], keywords: [], image: '', art: '', legal: true, gameChanger: false, url: '', ...o,
});
const deck = (commanders: Card[], entries: [Card, number][] = []): Deck => ({
  id: 'd', name: 'D', commanders, entries: entries.map(([c, qty]) => ({ card: c, qty })), targets: {}, updated: 0,
});
const basic = (name: string, c: 'W' | 'U' | 'G') => card({ name, typeLine: `Basic Land — ${name}`, produces: [c], identity: [c] });

describe('detectRoles', () => {
  const cases: [string, string, Role[], Partial<Card>?][] = [
    ['Sol Ring', '{T}: Add {C}{C}.', ['ramp'], { typeLine: 'Artifact' }],
    ['Birds of Paradise', 'Flying\n{T}: Add one mana of any color.', ['ramp'], { typeLine: 'Creature — Bird' }],
    ['Cultivate', 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.', ['ramp']],
    ['Farseek', 'Search your library for a Plains, Island, Swamp, or Mountain card, put it onto the battlefield tapped, then shuffle.', ['ramp']],
    ['Swords to Plowshares', 'Exile target creature. Its controller gains life equal to its power.', ['removal']],
    ['Path to Exile', 'Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.', ['removal']],
    ['Beast Within', 'Destroy target permanent. Its controller creates a 3/3 green Beast creature token.', ['removal']],
    ['Chaos Warp', 'The owner of target permanent shuffles it into their library, then reveals the top card of their library. If it\'s a permanent card, they put it onto the battlefield.', ['removal']],
    ['Lightning Bolt', 'Lightning Bolt deals 3 damage to any target.', ['removal']],
    ['Wrath of God', 'Destroy all creatures. They can\'t be regenerated.', ['wipe']],
    ['Toxic Deluge', 'As an additional cost to cast this spell, pay X life.\nAll creatures get -X/-X until end of turn.', ['wipe']],
    ['Blasphemous Act', 'This spell costs {1} less to cast for each creature on the battlefield.\nBlasphemous Act deals 13 damage to each creature.', ['wipe']],
    ['Cyclonic Rift', 'Return target nonland permanent you don\'t control to its owner\'s hand.\nOverload {6}{U}', ['removal', 'wipe'], { keywords: ['Overload'] }],
    ['Counterspell', 'Counter target spell.', ['counter']],
    ['Rhystic Study', 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.', ['draw']],
    ['Demonic Tutor', 'Search your library for a card, put that card into your hand, then shuffle.', ['tutor']],
    ['Heroic Intervention', 'Permanents you control gain hexproof and indestructible until end of turn.', ['protection']],
    ['Cloudshift', 'Exile target creature you control, then return that card to the battlefield under your control.', ['protection']],
    ['Eternal Witness', 'When this creature enters, you may return target card from your graveyard to your hand.', ['recursion']],
    ['Reanimate', 'Put target creature card from a graveyard onto the battlefield under your control. You lose life equal to its mana value.', ['recursion']],
    ['Rest in Peace', 'When this enchantment enters, exile all graveyards.\nIf a card or token would be put into a graveyard from anywhere, exile it instead.', ['gravehate']],
    ['Craterhoof Behemoth', 'Haste\nWhen this creature enters, creatures you control gain trample and get +X/+X until end of turn, where X is the number of creatures you control.', ['finisher'], { typeLine: 'Creature — Beast' }],
    ['Time Warp', 'Target player takes an extra turn after this one.', ['finisher']],
    ['Animate Dead', "Enchant creature card in a graveyard\nWhen this Aura enters, if it's on the battlefield, it loses \"enchant creature card in a graveyard\" and gains \"enchant creature put onto the battlefield with this Aura.\" Return enchanted creature card to the battlefield under your control and attach this Aura to it. When this Aura leaves the battlefield, that creature's controller sacrifices it.\nEnchanted creature gets -1/-0.", ['recursion']],
    ['Victimize', 'Choose two target creature cards in your graveyard. Sacrifice a creature. If you do, return the chosen cards to the battlefield tapped.', ['recursion']],
    ['Windfall', 'Each player discards their hand, then draws cards equal to the greatest number of cards a player discarded this way.', ['draw']],
    ['Grave Pact', 'Whenever a creature you control dies, each other player sacrifices a creature of their choice.', ['removal']],
    ['Darksteel Mutation', 'Enchant creature\nEnchanted creature is an Insect artifact creature with base power and toughness 0/1 and has indestructible, and it loses all other abilities, card types, and creature types.', ['removal', 'protection']],
    ['Massacre Wurm', 'When this creature enters, creatures your opponents control get -2/-2 until end of turn.\nWhenever a creature an opponent controls dies, that player loses 2 life.', ['wipe']],
    ['Grizzly Bears', '', []],
    ['Psychosis Crawler', 'Whenever you draw a card, each opponent loses 1 life.', []],
    ['Hexproof bear', 'Hexproof', []],
    ['Command Tower', '{T}: Add one mana of any color in your commander\'s color identity.', [], { typeLine: 'Land' }],
  ];
  it.each(cases)('%s', (name, text, roles, extra) => {
    expect(detectRoles(card({ name, text, ...extra })).sort()).toEqual([...roles].sort());
  });
});

describe('analysis', () => {
  const atraxa = card({ name: 'Atraxa', typeLine: 'Legendary Creature — Angel', manaCost: '{G}{W}{U}{B}', cmc: 4, identity: ['W', 'U', 'B', 'G'] });
  it('reads hybrid and Phyrexian symbols', () => {
    expect(pips('{2}{W}{W/U}{B/P}{2/R}')).toEqual({ W: 1.5, U: 0.5, B: 0, R: 0.5, G: 0 });
  });
  it('flags illegal cards', () => {
    const { issues } = analyze(deck([atraxa], [[card({ name: 'Bolt', identity: ['R'] }), 2], [card({ name: 'Ban', legal: false }), 1]]));
    expect(issues).toHaveLength(3);
  });
  it('counts a removal-and-wipe card once as interaction', () => {
    const rift = card({ name: 'Rift', text: "Return target nonland permanent you don't control to its owner's hand.\nOverload {6}{U}" });
    expect(analyze(deck([atraxa], [[rift, 1]])).interaction.count).toBe(1);
  });
  it('knows copy-limit exceptions', () => {
    expect(copyLimit(card({ text: 'A deck can have any number of cards named Rat Colony.' }))).toBe(Infinity);
    expect(copyLimit(card({ text: 'A deck can have up to seven cards named Seven Dwarves.' }))).toBe(7);
    expect(copyLimit(card({}))).toBe(1);
  });
  it('pairs partners', () => {
    const p = (name: string, text: string) => card({ name, text });
    expect(canPair(p('A', 'Flying\nPartner (You can have two commanders if both have partner.)'), p('B', 'Partner'))).toBe(true);
    expect(canPair(p('A', 'Partner'), p('B', 'Partner with C (…)'))).toBe(false);
    expect(canPair(p('A', 'Partner with B (…)'), p('B', 'Partner with A (…)'))).toBe(true);
    expect(canPair(p('A', 'Flying'), p('B', 'Partner'))).toBe(false);
  });
});

describe('lands', () => {
  const cmd = card({ name: 'Cmd', manaCost: '{1}{W}{U}', cmc: 3, typeLine: 'Legendary Creature', identity: ['W', 'U'] });
  it('matches the published formula for a typical deck', () => {
    const bears = card({ name: 'Bear', cmc: 3, typeLine: 'Creature' });
    const rocks = card({ name: 'Rock', cmc: 3, typeLine: 'Artifact', text: '{T}: Add {C}.' });
    const cheap = card({ name: 'Signet', cmc: 2, typeLine: 'Artifact', text: '{T}: Add {C}.' });
    const p = planLands(deck([cmd], [[bears, 41], [rocks, 10], [cheap, 10]]));
    expect(p.cheap).toBe(10);
    expect(p.recommended).toBe(38); // 31.42 + 3.13 * 2.84 - 0.28 * 10 = 37.5
  });
  it('splits basics by demand and fills exactly to target', () => {
    const w = card({ name: 'W', manaCost: '{W}{W}', cmc: 2 });
    const u = card({ name: 'U', manaCost: '{U}', cmc: 1 });
    const split = splitBasics(deck([cmd], [[w, 10], [u, 5]]), 36);
    expect((split.W ?? 0) + (split.U ?? 0)).toBe(36);
    expect(split.W!).toBeGreaterThan(split.U! * 2);
  });
  it('sees through fetch lands', () => {
    const strand = card({ typeLine: 'Land', text: '{T}, Pay 1 life, Sacrifice this land: Search your library for a Plains or Island card, put it onto the battlefield, then shuffle.' });
    const wilds = card({ typeLine: 'Land', text: '{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.' });
    expect(sourcesOf(strand, ['U', 'G'])).toEqual(['U']);
    expect(sourcesOf(wilds, ['U', 'G'])).toEqual(['U', 'G']);
  });
  it('finds the most demanding card per color', () => {
    const wrath = card({ name: 'Wrath', manaCost: '{2}{W}{W}', cmc: 4 });
    const w = colorNeeds(deck([cmd], [[wrath, 1], [basic('Plains', 'W'), 12]]))[0];
    expect(w).toMatchObject({ color: 'W', needed: 26, lands: 12, driver: { name: 'Wrath' } });
  });
});

describe('decklist', () => {
  it('reads Moxfield, Archidekt and Arena styles', () => {
    const p = parseDecklist(`Commander\n1 Atraxa, Praetors' Voice (2X2) 190 *F*\n\nDeck\n1x Sol Ring (c21) 263 [Ramp]\n10 Forest\n2 Forest\nFire // Ice\n\nSideboard\n1 Bolt`);
    expect(p.commanders).toEqual(["Atraxa, Praetors' Voice"]);
    expect(p.main).toEqual([{ name: 'Sol Ring', qty: 1 }, { name: 'Forest', qty: 12 }, { name: 'Fire // Ice', qty: 1 }]);
    expect(parseDecklist('1x Krenko, Mob Boss (dmr) 1 [Commander{top}]').commanders).toEqual(['Krenko, Mob Boss']);
  });
  it('round-trips', () => {
    const d = deck([card({ name: 'Cmd' })], [[card({ name: 'Sol Ring' }), 1]]);
    expect(parseDecklist(formatDecklist(d))).toEqual({ commanders: ['Cmd'], main: [{ name: 'Sol Ring', qty: 1 }] });
  });
});

describe('api shapes', () => {
  it('builds EDHREC slugs', () => {
    expect(slugify("Atraxa, Praetors' Voice")).toBe('atraxa-praetors-voice');
    expect(slugify('Lim-Dûl the Necromancer')).toBe('lim-dul-the-necromancer');
    expect(slugify('Esika, God of the Tree // The Prismatic Bridge')).toBe('esika-god-of-the-tree');
  });
  it('parses an EDHREC page', () => {
    const p = parsePage({ creature: 30, land: 36, container: { json_dict: { card: { num_decks: 9 }, cardlists: [{ header: 'Top Cards', cardviews: [{ name: 'Sol Ring', num_decks: 80, potential_decks: 100, synergy: 0.1 }] }] } } });
    expect(p.sections[0].raw[0]).toEqual({ name: 'Sol Ring', inclusion: 0.8, synergy: 0.1 });
    expect(p.averages).toEqual({ Creature: 30, Land: 36 });
  });
  it('reads double-faced cards', () => {
    const c = toCard({ name: 'A // B', cmc: 2, type_line: 'Instant // Land', color_identity: ['U'], card_faces: [
      { mana_cost: '{1}{U}', oracle_text: 'Front', image_uris: { normal: 'f' }, colors: ['U'] },
      { mana_cost: '', oracle_text: 'Back', image_uris: { normal: 'b' } },
    ] });
    expect(c).toMatchObject({ manaCost: '{1}{U}', text: 'Front\nBack', image: 'f', backImage: 'b' });
  });
});
