import type { Card } from './types';

/** Text using Scryfall's own search syntax (o:, t:, quotes, brackets) is passed through untouched. */
export const isAdvanced = (text: string) => /[:<>=()"]|(?:^|\s)-\w/.test(text);

const clean = (text: string) => text.trim().replace(/["\\]/g, '');

export const nameQuery = (text: string) =>
  clean(text).split(/\s+/).map((w) => `name:"${w}"`).join(' ');

/** Rules text, card type, or Scryfall's community tags, so player terms like "sac outlet" work too. */
export function keywordQuery(text: string): string {
  const words = clean(text);
  const tag = words.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `(o:"${words}" or t:"${words}"${tag ? ` or otag:"${tag}"` : ''})`;
}

const MECHANICS: [RegExp, string][] = [
  [/\+1\/\+1 counter/, '+1/+1 counter'],
  [/-1\/-1 counter/, '-1/-1 counter'],
  [/poison counter|\binfect\b|\btoxic\b/, 'poison'],
  [/treasure/, 'treasure'],
  [/\bfood\b/, 'food'],
  [/\bclue|investigate/, 'clue'],
  [/\btokens?\b/, 'token'],
  [/sacrifice/, 'sacrifice'],
  [/\bdies\b/, 'dies'],
  [/graveyard/, 'graveyard'],
  [/\bmills?\b/, 'mill'],
  [/discard/, 'discard'],
  [/landfall|land (?:you control )?enters/, 'landfall'],
  [/\benters\b/, 'enters'],
  [/instant (?:and|or) sorcery|noncreature spell/, 'instant or sorcery'],
  [/enchantment/, 'enchantment'],
  [/artifact/, 'artifact'],
  [/equipment|equipped/, 'equipment'],
  [/\baura/, 'aura'],
  [/you gain .*life|gain life|lifelink/, 'gain life'],
  [/loses? .*life/, 'loses life'],
  [/combat damage to a player/, 'combat damage to a player'],
  [/exile .*return/, 'blink'],
  [/draws? (?:a|two|three|your|x|cards|that many)/, 'draw a card'],
];

// On so many creatures that searching them says little about the deck.
const EVERGREEN = new Set([
  'flying', 'vigilance', 'trample', 'haste', 'reach', 'first strike', 'double strike', 'deathtouch',
  'lifelink', 'menace', 'ward', 'hexproof', 'indestructible', 'defender', 'flash', 'partner', 'partner with',
  'choose a background', "doctor's companion", 'friends forever', 'transform',
]);

/** Search terms worth trying for these commanders, most distinctive first. */
export function commanderKeywords(commanders: Card[], limit = 8): string[] {
  const found = new Set<string>();
  const texts = commanders.map((c) => c.text.toLowerCase().replace(/\([^)]*\)/g, ''));
  for (const c of commanders) {
    for (const k of c.keywords) if (!EVERGREEN.has(k.toLowerCase())) found.add(k.toLowerCase());
  }
  // A commander that names its own creature type wants more of them.
  commanders.forEach((c, i) => {
    const subtypes = c.typeLine.split(' // ')[0].split('—')[1]?.trim().split(/\s+/) ?? [];
    // Its own name often contains the type, so ignore that.
    const rules = texts[i].replaceAll(c.name.split(' // ')[0].toLowerCase(), '');
    for (const s of subtypes) if (new RegExp(`\\b${s.toLowerCase()}s?\\b`).test(rules)) found.add(s.toLowerCase());
  });
  for (const [test, term] of MECHANICS) if (texts.some((t) => test.test(t))) found.add(term);
  return [...found].slice(0, limit);
}
