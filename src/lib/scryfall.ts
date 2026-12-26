import { frontName, nameKey, type Card, type Color } from './types';

const API = 'https://api.scryfall.com';

// Scryfall allows 2 requests/second on search, named and collection, and 10/second elsewhere.
function throttle(gapMs: number) {
  let next = 0;
  return async () => {
    const now = Date.now();
    const at = Math.max(now, next);
    next = at + gapMs;
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  };
}
const slow = throttle(520);
const fast = throttle(110);

export class ApiError extends Error {}

async function request(path: string, wait: () => Promise<void>, init?: RequestInit): Promise<any | null> {
  await wait();
  // Scryfall occasionally refuses a request without CORS headers, which looks like a network failure. Pause, then retry once.
  const res = await fetch(API + path, init).catch(async () => {
    await new Promise((r) => setTimeout(r, 2500));
    await wait();
    return fetch(API + path, init).catch(() => {
      throw new ApiError("Scryfall isn't answering. You may be offline, or it may be limiting requests. Wait a minute, then try again.");
    });
  });
  if (res.status === 404) return null;
  if (res.status === 429) throw new ApiError('Scryfall is limiting requests. Wait a minute, then try again.');
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(body?.details ?? `Scryfall returned an error (${res.status}).`);
  return body;
}

export function toCard(raw: any): Card {
  const faces: any[] = raw.card_faces ?? [];
  const front = faces[0] ?? raw;
  const images = raw.image_uris ?? front.image_uris ?? {};
  const join = (key: string) => raw[key] ?? faces.map((f) => f[key]).filter(Boolean).join('\n');
  const price = raw.prices?.usd ?? raw.prices?.usd_foil;
  return {
    id: raw.oracle_id ?? front.oracle_id ?? raw.id,
    name: raw.name,
    manaCost: front.mana_cost ?? raw.mana_cost ?? '',
    cmc: raw.cmc ?? front.cmc ?? 0,
    typeLine: raw.type_line ?? front.type_line ?? '',
    text: join('oracle_text'),
    identity: raw.color_identity ?? [],
    colors: raw.colors ?? front.colors ?? [],
    produces: raw.produced_mana ?? [],
    keywords: raw.keywords ?? [],
    image: images.normal ?? '',
    backImage: raw.image_uris ? undefined : faces[1]?.image_uris?.normal,
    art: images.art_crop ?? '',
    rank: raw.edhrec_rank,
    price: price ? Number(price) : undefined,
    legal: raw.legalities?.commander === 'legal',
    gameChanger: Boolean(raw.game_changer),
    url: (raw.scryfall_uri ?? '').split('?')[0],
  };
}

const known = new Map<string, Card>();
const remember = (raw: any) => {
  const card = toCard(raw);
  known.set(nameKey(card.name), card);
  return card;
};

const searches = new Map<string, { cards: Card[]; total: number }>();
export async function search(
  query: string,
  order: 'edhrec' | 'name' | 'cmc' | 'usd' = 'edhrec',
): Promise<{ cards: Card[]; total: number }> {
  const params = new URLSearchParams({ q: query, order, unique: 'cards' });
  const key = String(params);
  const before = searches.get(key);
  if (before) return before;
  const body = await request(`/cards/search?${key}`, slow);
  const found = { cards: (body?.data ?? []).map(remember), total: body?.total_cards ?? 0 };
  searches.set(key, found);
  return found;
}

export async function autocomplete(text: string): Promise<string[]> {
  if (text.trim().length < 2) return [];
  const body = await request(`/cards/autocomplete?${new URLSearchParams({ q: text })}`, fast);
  return body?.data ?? [];
}

/** Look up many cards by name, 75 per request. Results keep the order of `names`. */
export async function fetchCards(names: string[]): Promise<{ cards: Card[]; missing: string[] }> {
  const unique = [...new Map(names.map((n) => [nameKey(n), frontName(n).trim()])).entries()];
  const wanted = unique.filter(([key]) => !known.has(key)).map(([, name]) => name);
  for (let i = 0; i < wanted.length; i += 75) {
    const body = await request('/cards/collection', slow, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiers: wanted.slice(i, i + 75).map((name) => ({ name })) }),
    });
    (body?.data ?? []).forEach(remember);
  }
  const cards: Card[] = [];
  const missing: string[] = [];
  for (const [key, name] of unique) {
    const card = known.get(key);
    if (card) cards.push(card);
    else missing.push(name);
  }
  return { cards, missing };
}

/** `id<=wub f:commander`, or `id<=c` for a colorless commander. */
export const identityFilter = (identity: Color[]) =>
  `id<=${identity.length ? identity.join('').toLowerCase() : 'c'} f:commander`;

export const symbolUrl = (symbol: string) =>
  `https://svgs.scryfall.io/card-symbols/${symbol.replace(/[{}/]/g, '')}.svg`;
