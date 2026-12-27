import { describe, expect, it } from 'vitest';
import { analyze } from './analysis';
import { commanderKeywords, isAdvanced, keywordQuery, nameQuery } from './keywords';
import { colorNeeds, planLands, splitBasics } from './lands';
import { detectRoles } from './roles';
import { countsAsLand, type Card, type Deck } from './types';

const card = (o: Partial<Card>): Card => ({
  id: o.name ?? 'x', name: 'X', manaCost: '', cmc: 0, typeLine: 'Instant', text: '', identity: [], colors: [],
  produces: [], keywords: [], image: '', art: '', legal: true, gameChanger: false, url: '', ...o,
});
const recovery = card({
  name: 'Bala Ged Recovery // Bala Ged Sanctuary', manaCost: '{2}{G}', cmc: 3, typeLine: 'Sorcery // Land', produces: ['G'], identity: ['G'],
  text: 'Return target card from your graveyard to your hand.\nThis land enters tapped.\n{T}: Add {G}.',
});
const itlimoc = card({
  name: 'Growing Rites of Itlimoc // Itlimoc, Cradle of the Sun', typeLine: 'Legendary Enchantment // Legendary Land', produces: ['G'],
  text: 'At the beginning of your end step, if you control four or more creatures, transform Growing Rites of Itlimoc.\n{T}: Add {G}.',
});
const forest = card({ name: 'Forest', typeLine: 'Basic Land — Forest', produces: ['G'], identity: ['G'] });
const leader = card({ name: 'Leader', manaCost: '{1}{G}', cmc: 2, typeLine: 'Legendary Creature — Elf', identity: ['G'] });
const deck: Deck = {
  id: 'd', name: 'D', commanders: [leader], targets: {}, updated: 0,
  entries: [{ card: forest, qty: 10 }, { card: recovery, qty: 1 }, { card: itlimoc, qty: 1 }],
};

describe('MDFCs', () => {
  it('count as lands, but cards that transform into lands do not', () => {
    expect(countsAsLand(recovery)).toBe(true);
    expect(countsAsLand(itlimoc)).toBe(false);
    expect(analyze(deck)).toMatchObject({ lands: 11, mdfcs: 1, total: 13 });
    expect(planLands(deck).current).toBe(11);
  });
  it('supply color and take a basic slot', () => {
    expect(colorNeeds(deck)[0]).toMatchObject({ lands: 11, other: 1 });
    expect(splitBasics(deck, 36)).toEqual({ G: 35 });
  });
  it('keep their spell role without becoming ramp', () => {
    expect(detectRoles(recovery)).toEqual(['recursion']);
  });
  it('still appear in the curve', () => {
    expect(analyze(deck).curve[3].cards).toHaveLength(1);
  });
});

describe('keyword search', () => {
  it('searches text, type and theme for plain words', () => {
    expect(nameQuery('sac outlet')).toBe('name:"sac" name:"outlet"');
    expect(keywordQuery('sac outlet')).toBe('(o:"sac outlet" or t:"sac outlet" or otag:"sac-outlet")');
  });
  it('leaves Scryfall syntax alone', () => {
    expect(isAdvanced('o:proliferate')).toBe(true);
    expect(isAdvanced('t:elf -t:legendary')).toBe(true);
    expect(isAdvanced('+1/+1 counter')).toBe(false);
    expect(isAdvanced('Will-o\'-the-Wisp')).toBe(false);
  });
  it('finds what a commander cares about', () => {
    const atraxa = card({ typeLine: 'Legendary Creature — Phyrexian Angel', keywords: ['Flying', 'Proliferate'], text: 'Flying\nAt the beginning of your end step, proliferate.' });
    expect(commanderKeywords([atraxa])).toEqual(['proliferate']);
    const ur = card({ name: 'The Ur-Dragon', typeLine: 'Legendary Creature — Dragon Avatar', keywords: ['Eminence', 'Flying'], text: 'Eminence — As long as The Ur-Dragon is in the command zone, other Dragon spells you cast cost {1} less to cast.' });
    expect(commanderKeywords([ur])).toContain('dragon');
  });
});
