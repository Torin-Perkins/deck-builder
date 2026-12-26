import type { Deck } from './types';
import { nameKey } from './types';

export interface ParsedLine { qty: number; name: string }
export interface ParsedList { commanders: string[]; main: ParsedLine[] }

const SKIP = /^(sideboard|maybeboard|considering|tokens?|about)\b/i;
const HEADER = /^(?:\/\/\s*|#+\s*)?(commanders?|deck|mainboard|main|companion|creatures?|instants?|sorcer(?:y|ies)|artifacts?|enchantments?|planeswalkers?|battles?|lands?|sideboard|maybeboard|considering|tokens?|about)\s*(?:\(\d+\))?\s*:?$/i;

/** Reads plain-text lists exported by Moxfield, Archidekt, Arena, MTGO and similar. */
export function parseDecklist(text: string): ParsedList {
  const commanders: string[] = [];
  const main = new Map<string, ParsedLine>();
  let section = 'deck';
  for (const line of text.split(/\r?\n/).map((l) => l.trim())) {
    if (!line) {
      // Exports put the commander in its own block, closed by a blank line.
      if (section.startsWith('commander') && commanders.length) section = 'deck';
      continue;
    }
    const header = HEADER.exec(line);
    if (header) { section = header[1].toLowerCase(); continue; }
    if (/^(\/\/|#)/.test(line) || SKIP.test(section)) continue;
    if (/^SB:/i.test(line)) continue;
    const m = /^(?:(\d+)\s*x?\s+)?(.+)$/i.exec(line)!;
    const tagged = /\*CMDR\*|\[commander\b/i.test(m[2]);
    if (/\[(?:maybeboard|sideboard)\b/i.test(m[2])) continue;
    const name = m[2]
      .replace(/\s*\*[A-Z]+\*/g, '')
      .replace(/\s*\^[^^]*\^/g, '')
      .replace(/\s*\[[^\]]*\]/g, '')
      .replace(/\s+\([A-Za-z0-9]{2,6}\)(?:\s+\S+)?\s*$/, '')
      .replace(/\s+#.*$/, '')
      .trim();
    if (!name) continue;
    if (tagged || section.startsWith('commander')) { commanders.push(name); continue; }
    const key = nameKey(name);
    const prev = main.get(key);
    main.set(key, { name, qty: (prev?.qty ?? 0) + Number(m[1] ?? 1) });
  }
  return { commanders, main: [...main.values()] };
}

export function formatDecklist(deck: Deck): string {
  const lines = [...deck.entries].sort((a, b) => a.card.name.localeCompare(b.card.name)).map((e) => `${e.qty} ${e.card.name}`);
  return ['Commander', ...deck.commanders.map((c) => `1 ${c.name}`), '', 'Deck', ...lines].join('\n');
}
