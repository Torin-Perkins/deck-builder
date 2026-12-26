import { cached } from './cache';
import { ApiError, fetchCards } from './scryfall';
import { frontName, type Card, type CardType } from './types';

const API = 'https://json.edhrec.com/pages/commanders';

export interface Idea {
  card: Card;
  /** Share of this commander's decks that run the card, 0-1. */
  inclusion: number;
  /** Inclusion here minus inclusion across all decks that could run it, -1 to 1. */
  synergy: number;
}
export interface Profile {
  decks: number;
  url: string;
  sections: { title: string; ideas: Idea[] }[];
  themes: { name: string; slug: string; count: number }[];
  averages: Partial<Record<CardType, number>>;
}

export const slugify = (name: string) =>
  frontName(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’",.!?:]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

async function getPage(slug: string, theme?: string): Promise<any | null> {
  let res: Response;
  try {
    res = await fetch(`${API}/${slug}${theme ? `/${theme}` : ''}.json`);
  } catch {
    throw new ApiError('Could not reach EDHREC.');
  }
  // EDHREC's storage answers 403 for pages that do not exist.
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) throw new ApiError(`EDHREC returned an error (${res.status}).`);
  const page = await res.json();
  const moved = /\/commanders\/([a-z0-9-]+)/.exec(page.redirect ?? '')?.[1];
  return moved && moved !== slug ? getPage(moved, theme) : page;
}

const AVERAGE_KEYS: Record<string, CardType> = {
  creature: 'Creature', instant: 'Instant', sorcery: 'Sorcery', artifact: 'Artifact',
  enchantment: 'Enchantment', planeswalker: 'Planeswalker', battle: 'Battle', land: 'Land',
};

interface RawIdea { name: string; inclusion: number; synergy: number }
export function parsePage(page: any) {
  const lists: any[] = page.container?.json_dict?.cardlists ?? [];
  const sections = lists.map((list) => ({
    title: String(list.header ?? 'Cards'),
    raw: (list.cardviews ?? []).map((v: any): RawIdea => ({
      name: v.name,
      inclusion: v.potential_decks ? (v.num_decks ?? 0) / v.potential_decks : 0,
      synergy: v.synergy ?? 0,
    })) as RawIdea[],
  }));
  const averages: Profile['averages'] = {};
  for (const [key, type] of Object.entries(AVERAGE_KEYS)) {
    if (typeof page[key] === 'number') averages[type] = page[key];
  }
  const themes = (page.panels?.taglinks ?? [])
    .map((t: any) => ({ name: t.value, slug: t.slug, count: t.count ?? 0 }))
    .filter((t: any) => t.name && t.slug);
  const decks = page.container?.json_dict?.card?.num_decks ?? page.num_decks_avg ?? 0;
  return { sections, averages, themes, decks: Number(decks) || 0 };
}

/** EDHREC's view of a commander (or partner pair). Null when it has no page. */
export async function fetchProfile(commanders: Card[], theme?: string): Promise<Profile | null> {
  const slugs = commanders.map((c) => slugify(c.name)).sort();
  const candidates = slugs.length > 1 ? [slugs.join('-'), [...slugs].reverse().join('-')] : slugs;
  return cached(`edhrec:v1:${slugs.join('+')}:${theme ?? ''}`, async () => {
    for (const slug of candidates) {
      const page = await getPage(slug, theme);
      if (!page) continue;
      const { sections, ...rest } = parsePage(page);
      const { cards } = await fetchCards(sections.flatMap((s) => s.raw.map((r) => r.name)));
      const byName = new Map(cards.map((c) => [frontName(c.name), c]));
      return {
        ...rest,
        url: `https://edhrec.com/commanders/${slug}${theme ? `/${theme}` : ''}`,
        sections: sections
          .map((s) => ({
            title: s.title,
            ideas: s.raw.flatMap((r) => {
              const card = byName.get(frontName(r.name));
              return card ? [{ card, inclusion: r.inclusion, synergy: r.synergy }] : [];
            }),
          }))
          .filter((s) => s.ideas.length),
      };
    }
    return null;
  });
}

/** The most-built commanders of the past two years, by EDHREC deck count. */
export function topCommanders(count = 24): Promise<Card[]> {
  return cached('edhrec:top:v1', async () => {
    const page = await getPage('year');
    const names = page ? parsePage(page).sections.flatMap((s) => s.raw.map((r) => r.name)) : [];
    // Partner pairs are listed as "A // B"; only single commanders can start a deck here.
    const { cards } = await fetchCards(names.filter((n) => !n.includes(' // ')).slice(0, count));
    if (!cards.length) throw new ApiError('EDHREC sent no commanders.');
    return cards;
  });
}

/** Every card on the page once, most-played first. */
export function allIdeas(profile: Profile | null): Idea[] {
  const seen = new Map<string, Idea>();
  for (const s of profile?.sections ?? []) for (const i of s.ideas) seen.set(i.card.id, i);
  return [...seen.values()].sort((a, b) => b.inclusion - a.inclusion);
}
