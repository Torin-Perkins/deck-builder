import { analyze, deckIdentity, fitsIdentity } from './analysis';
import { formatDecklist } from './decklist';
import { colorNeeds, planLands } from './lands';
import { ROLE_INFO } from './roles';
import { fetchCards } from './scryfall';
import { nameKey, type Card, type Deck } from './types';

export interface Pick { card: Card; reason: string }
export interface Advice {
  summary: string;
  strengths: string[];
  weaknesses: string[];
  manaBase: string;
  adds: Pick[];
  cuts: Pick[];
  /** Names Claude gave that Scryfall doesn't know, or that this deck can't run. */
  rejected: string[];
}

const SYSTEM = `You are an experienced Commander (EDH) deck builder reviewing a player's deck.
Judge the deck against what its commander wants to do, not against a generic template. The role counts are automated estimates and can be wrong; trust the list over the counts.
Suggest only real, Commander-legal Magic cards inside the deck's color identity that are not already in it, using exact English card names. Cuts must be cards from the list, never the commander.
When the deck has 100 cards, give the same number of adds and cuts. When it has fewer, give mostly adds. Each reason is one sentence naming what the card does for this deck.
Write plainly, for a player who knows the game.`;

export function describeDeck(deck: Deck, request: string): string {
  const s = analyze(deck);
  const plan = planLands(deck);
  const colors = colorNeeds(deck).map((c) => `${c.color}: ${c.lands} lands, ${c.other} other sources, ${Math.round(c.pips)} pips`);
  return [
    `Color identity: ${deckIdentity(deck).join('') || 'colorless'}`,
    `Cards: ${s.total}/100. Average mana value of nonland cards: ${s.averageMv.toFixed(2)}.`,
    `Lands: ${s.lands}, including ${s.mdfcs} modal double-faced spells with a land back (formula suggests ${plan.recommended}). ${colors.join('; ')}`,
    `Types: ${Object.entries(s.types).map(([t, n]) => `${t} ${n}`).join(', ')}`,
    `Roles: ${s.roles.map((r) => `${ROLE_INFO[r.role].label} ${r.count}`).join(', ')}. Interaction in total: ${s.interaction.count}.`,
    `Curve: ${s.curve.map((c) => `${c.label}: ${c.cards.length}`).join(', ')}`,
    '', formatDecklist(deck), '',
    `What the player asked: ${request.trim() || 'Review the deck and suggest improvements.'}`,
  ].join('\n');
}

/** For players without an API key: paste into any Claude chat. */
export const promptForChat = (deck: Deck, request: string) => `${SYSTEM}\n\n${describeDeck(deck, request)}`;

export async function askClaude(deck: Deck, request: string, apiKey: string, signal: AbortSignal): Promise<Advice> {
  // Loaded on demand: most visits never open the advisor.
  const [{ default: Anthropic }, { z }, { betaZodOutputFormat }] = await Promise.all([
    import('@anthropic-ai/sdk'), import('zod'), import('@anthropic-ai/sdk/helpers/beta/zod'),
  ]);
  const picks = z.array(z.object({ name: z.string(), reason: z.string() }));
  const schema = z.object({
    summary: z.string().describe('Two or three sentences answering what the player asked'),
    strengths: z.array(z.string()),
    weaknesses: z.array(z.string()),
    mana_base: z.string().describe('Land count, color balance and specific land advice'),
    adds: picks,
    cuts: picks,
  });
  // The key is the player's own, kept in their browser, and goes only to Anthropic.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  let reply;
  try {
    const message = await client.beta.messages.stream({
      model: 'claude-opus-5-6',
      max_tokens: 32000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content: describeDeck(deck, request) }],
      output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
    }, { signal }).finalMessage();
    if (message.stop_reason !== 'end_turn' || !message.parsed_output) {
      throw new Error(message.stop_reason === 'refusal' ? 'Claude declined this request. Try rewording it.' : 'The answer came back incomplete. Try again.');
    }
    reply = message.parsed_output;
  } catch (e) {
    if (e instanceof Anthropic.APIUserAbortError) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Anthropic rejected that API key. Check it and try again.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Your Anthropic account hit its rate limit. Wait a minute, then try again.');
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Could not reach Anthropic. Check your connection.');
    if (e instanceof Anthropic.APIError) throw new Error(`Anthropic returned an error: ${e.message}`);
    throw e;
  }

  const identity = deckIdentity(deck);
  const inDeck = new Map(deck.entries.map((e) => [nameKey(e.card.name), e.card]));
  const { cards } = await fetchCards(reply.adds.map((a) => a.name));
  const found = new Map(cards.map((c) => [nameKey(c.name), c]));
  const adds: Pick[] = [];
  const rejected: string[] = [];
  for (const { name, reason } of reply.adds) {
    const key = nameKey(name);
    const card = found.get(key);
    if (inDeck.has(key)) continue;
    if (card && card.legal && fitsIdentity(card, identity)) adds.push({ card, reason });
    else rejected.push(name);
  }
  const cuts = reply.cuts.flatMap(({ name, reason }) => {
    const card = inDeck.get(nameKey(name));
    return card ? [{ card, reason }] : [];
  });
  return { summary: reply.summary, strengths: reply.strengths, weaknesses: reply.weaknesses, manaBase: reply.mana_base, adds, cuts, rejected };
}
