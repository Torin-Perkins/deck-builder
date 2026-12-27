import { isLand, isLandMdfc, type Card, type Entry, type Role } from './types';

export const ROLE_INFO: Record<Role, { label: string; help: string; min: number; max: number; query: string }> = {
  ramp: { label: 'Ramp', help: 'Mana rocks, mana creatures, land search and Treasure', min: 10, max: 14, query: 'otag:ramp -t:land' },
  draw: { label: 'Card draw', help: 'Draws cards or gives you cards to play from elsewhere', min: 10, max: 15, query: 'otag:card-advantage' },
  removal: { label: 'Targeted removal', help: 'Destroys, exiles, bounces or neutralizes one threat', min: 8, max: 13, query: 'otag:spot-removal' },
  wipe: { label: 'Board wipes', help: 'Clears many permanents at once', min: 2, max: 5, query: 'otag:sweeper' },
  counter: { label: 'Counterspells', help: 'Stops spells or abilities on the stack', min: 0, max: 10, query: 'otag:counterspell' },
  protection: { label: 'Protection', help: 'Keeps your board or commander safe', min: 3, max: 8, query: '(o:"gains hexproof" or o:"gain hexproof" or o:"gain indestructible" or o:"gains indestructible" or o:"phase out" or o:"phases out")' },
  tutor: { label: 'Tutors', help: 'Finds a specific nonland card', min: 0, max: 6, query: 'otag:tutor -otag:ramp -t:land' },
  recursion: { label: 'Recursion', help: 'Gets cards back from the graveyard', min: 2, max: 8, query: 'otag:recursion' },
  gravehate: { label: 'Graveyard hate', help: 'Exiles cards from graveyards', min: 1, max: 4, query: 'otag:graveyard-hate' },
  finisher: { label: 'Finishers', help: 'Ends the game or multiplies your damage', min: 2, max: 8, query: '(o:"extra turn" or o:"win the game" or o:"additional combat phase" or o:"each opponent loses" or o:/creatures you control get \\+[2-9X]/)' },
};

export const INTERACTION: Role[] = ['removal', 'wipe', 'counter'];

const LAND_WORDS = /\b(land|plains|island|swamp|mountain|forest)\b/;
const PERMANENT = '(?:creatures?|permanents?|artifacts?|enchantments?|planeswalkers?|battles?|tokens?)';

/** Rules-text heuristics. Players can correct any card, so aim for right on the common wordings. */
export function detectRoles(card: Card): Role[] {
  if (isLand(card)) return [];
  const printed = card.text.toLowerCase().replace(/\([^)]*\)/g, '').replace(/’/g, "'");
  // The land side's own mana ability doesn't make the spell ramp.
  const text = isLandMdfc(card) ? printed.replace(/^\{t\}: add .*$/gm, '') : printed;
  // Clauses keep a match from running into an unrelated sentence.
  const clauses = text.split(/[.\n•]|, then /).map((s) => s.trim()).filter(Boolean);
  const any = (test: (clause: string) => boolean) => clauses.some(test);
  const has = (re: RegExp) => any((c) => re.test(c));
  const roles = new Set<Role>();

  const landSearch = any((c) => {
    const what = /search your library for (.+?) cards?\b/.exec(c)?.[1];
    return !!what && LAND_WORDS.test(what);
  });
  if (
    (landSearch && /onto the battlefield/.test(text)) ||
    has(/\badds? (?:an additional |an amount of |one additional |\{|(?:one|two|three|four|five|six|seven|ten|x|that much|twice) )/) && /\bmana\b|\badds? [^.]*\{/.test(text) ||
    has(/create .*treasure token/) ||
    has(/untap target (?:land|forest|island|plains|swamp|mountain)/) ||
    has(/play (?:an|one|two|three|any number of) additional lands?/) ||
    has(/put (?:a|up to \w+|any number of) (?:basic )?land cards? from (?:your hand|among them|your graveyard).*onto the battlefield/) ||
    has(/spells? (?:you cast )?.*\bcosts? \{\w\} less to cast/) && !has(/^this spell costs/)
  ) roles.add('ramp');

  if (
    any((c) => /\bdraw (?:a|an|one|two|three|four|five|six|seven|x|that many|cards|twice)\b/.test(c.replace(/(?:whenever|if|when|the first time) (?:you|an opponent|a player)(?: would)? draws?[^,]*,?/g, ''))) ||
    has(/(?:each|target) player (?:discards .*)?draws/) ||
    has(/\bdraws? cards equal/) || has(/^draws? (?:a|two|three|four|five|six|seven|that many) cards?/) ||
    /each player discards [^.]*, then draws/.test(text) ||
    has(/(?:look at|reveal) the top .*into your hand/) ||
    /(?:look at|reveal) the top [^.]*\.[^.]*put [^.]*into your hand/.test(text) ||
    /exile the top [^.]*(?:\.[^.]*)?(?:may|can) (?:play|cast)/.test(text) ||
    has(/you may (?:play|cast) .*from the top of your library/)
  ) roles.add('draw');

  if (any((c) => {
    const what = /search your library (?:and\/or graveyard )?for (.+?cards?)\b/.exec(c)?.[1];
    return !!what && !LAND_WORDS.test(what);
  })) roles.add('tutor');

  const overload = card.keywords.includes('Overload') || /\boverload\b/.test(text);
  const own = /you control(?! or)(?! and)|\byou own\b/;
  const targeted = any((c) => {
    if (/graveyard/.test(c) && !/destroy|damage/.test(c)) return false;
    const hit = /\b(?:destroy|exile) (?:up to \w+ )?(?:other |another )?target ([^,]*)/.exec(c);
    if (hit && new RegExp(PERMANENT).test(hit[1]) && !(own.test(hit[1]) && !/don't control|opponent/.test(hit[1]))) return true;
    const bounce = /\breturn (?:up to \w+ )?(?:other |another )?target ([^,]*) to (?:its|their) owners?'?s? hands?/.exec(c);
    if (bounce && !/\byou control\b/.test(bounce[1])) return true;
    return (
      /target (?:[a-z]+ )*(?:creature|permanent)s? .*shuffles? (?:it|that)/.test(c) ||
      /put (?:up to \w+ )?target .*(?:on (?:the )?(?:top|bottom)|into its owner's library)/.test(c) ||
      /damage to (?:any target|(?:up to \w+ |another )?target (?:[a-z]+ )*(?:creature|planeswalker|permanent)|any other target)/.test(c) ||
      /damage divided as you choose/.test(c) ||
      /target creature .*gets? -(?:\d+|x)\/-(?:\d+|x)/.test(c) ||
      /\bfights? (?:up to \w+ )?(?:another |other )?target/.test(c) ||
      /(?:target (?:player|opponent)|each (?:other )?(?:player|opponent)|that player) sacrifices (?:a|an|one)\b/.test(c) ||
      /enchanted (?:creature|permanent) .*(?:can't attack|loses all|gets -[1-9]+\/-[1-9])/.test(c) ||
      /gain control of target (?!.*you control)/.test(c)
    );
  });
  if (targeted) roles.add('removal');

  const sweeping = any((c) => {
    if (/graveyard/.test(c)) return false;
    const hit = new RegExp(`\\b(?:destroy|exile|return) (?:all|each) ([^,]*?${PERMANENT}|nonland[^,]*)([^,]*)`).exec(c);
    if (hit && !/^ you control/.test(hit[2])) return true;
    return (
      /damage to each (?:other )?(?:[a-z]+ )*creature/.test(c) ||
      /(?:all|each) (?:other )?(?:[a-z]+ )*creatures?(?: your opponents control| you don't control)? gets? -(?:\d+|x)\/-(?:\d+|x)/.test(c) ||
      /creatures your opponents control get -(?:\d+|x)\/-(?:\d+|x)/.test(c) ||
      /each (?:player|opponent) sacrifices (?:all|two|three|four|five|six|x|half|the rest)/.test(c) ||
      /sacrifices the rest/.test(c)
    );
  });
  if (sweeping || (overload && targeted)) roles.add('wipe');

  if (has(/\bcounter (?:up to \w+ )?(?:target|that spell|all|each) ?.*(?:spell|abilit)/)) roles.add('counter');

  if (
    has(/\b(?:gains?|have|has) .*\b(?:hexproof|indestructible|shroud|protection from|ward)\b/) ||
    has(/\bphases? out\b/) ||
    has(/prevent all .*damage/) ||
    has(/(?:spells|creatures).* (?:you control|you cast) can't be (?:countered|the target)/) ||
    /exile (?:up to \w+ )?(?:another )?target [^.]*you control[^.]*[.,] (?:then )?return/.test(text)
  ) roles.add('protection');

  if (
    has(/\b(?:return|put) .*\bfrom (?:your|a|any|all) graveyards? (?:to|onto|into) /) ||
    has(/\breturn .*cards? .*in your graveyard to/) ||
    has(/(?:cast|play) .*from your graveyard/) ||
    has(/graveyard (?:gains|has) (?:flashback|escape)/) ||
    /(?:cards? in (?:your|a) graveyard|creature card in a graveyard)[^]*return [^.]*to the battlefield/.test(text)
  ) roles.add('recursion');

  if (
    has(/exile (?:target (?:player|opponent)'s|each (?:opponent|player)'s|all|all cards from (?:all|target \w+'s|each \w+'s)) graveyards?/) ||
    has(/exile (?:all cards from|(?:up to \w+ )?(?:other )?target (?:[a-z]+ )*cards? from) .*graveyard/) && !/exile [^.]*from your graveyard/.test(text) ||
    has(/would be put into .*graveyard.*exile (?:it|that card) instead/)
  ) roles.add('gravehate');

  if (
    has(/you win the game|loses the game/) ||
    has(/takes? (?:an|two) extra turns?/) ||
    has(/additional combat phase/) ||
    has(/creatures you control .*(?:get|gets) \+(?:[2-9]|x)\//) ||
    has(/double the (?:power|damage)|deals? (?:double|twice) that/) ||
    has(/each opponent loses (?:x|half|[3-9]|life equal|that much)/)
  ) roles.add('finisher');

  return [...roles];
}

export const rolesOf = (e: Entry): Role[] => e.roles ?? detectRoles(e.card);
