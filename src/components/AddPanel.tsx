import { useEffect, useRef, useState } from 'react';
import type { Actions } from '../App';
import { canPair, deckIdentity, mayPair } from '../lib/analysis';
import { ROLE_INFO } from '../lib/roles';
import { identityFilter, search } from '../lib/scryfall';
import { ROLES, TYPES, type Card, type Deck, type Role } from '../lib/types';
import { CardImage, Note } from './ui';

export function AddPanel({ deck, actions }: { deck: Deck; actions: Actions }) {
  const [text, setText] = useState('');
  const [type, setType] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [maxPrice, setMaxPrice] = useState('');
  const [partners, setPartners] = useState(false);
  const [state, setState] = useState<{ cards: Card[]; total: number; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useRef(0);
  const identity = deckIdentity(deck);
  const base = partners ? 'f:commander is:commander (keyword:partner or o:"friends forever" or t:background or o:"choose a background" or o:"doctor\'s companion" or t:"time lord")' : identityFilter(identity);
  const query = [
    base, text.trim(), type && `t:${type.toLowerCase()}`, role && ROLE_INFO[role].query, maxPrice && `usd<=${maxPrice}`,
  ].filter(Boolean).join(' ');

  useEffect(() => {
    const id = ++run.current;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const found = await search(query);
        if (id === run.current) setState({ ...found, cards: partners ? found.cards.filter((c) => canPair(deck.commanders[0], c)) : found.cards });
      } catch (e) {
        if (id === run.current) setState({ cards: [], total: 0, error: (e as Error).message });
      } finally {
        if (id === run.current) setBusy(false);
      }
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, partners]);

  return (
    <>
      <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Card name or Scryfall search, like o:proliferate" aria-label="Search cards" />
      <div className="filters">
        <select aria-label="Card type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Any type</option>{TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as Role | '')}>
          <option value="">Any role</option>{ROLES.map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}
        </select>
        <select aria-label="Price" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)}>
          <option value="">Any price</option>{[1, 2, 5, 10, 25].map((p) => <option key={p} value={p}>Up to ${p}</option>)}
        </select>
      </div>
      {deck.commanders.length === 1 && mayPair(deck.commanders[0]) && (
        <label className="check"><input type="checkbox" checked={partners} onChange={(e) => setPartners(e.target.checked)} />Find a second commander</label>
      )}
      <div aria-busy={busy}>
        {state?.error ? <Note tone="bad">{state.error}</Note>
          : !state ? <Note>Loading cards…</Note>
          : !state.cards.length ? <Note>No legal cards match. Try fewer filters.</Note>
          : <p className="row-note">{partners ? 'Open a card to add it to your command zone.' : `${state.total.toLocaleString()} cards in your colors, most played first`}</p>}
        <ul className="result-grid">
          {state?.cards.slice(0, 60).map((c) => {
            const inDeck = deck.entries.some((e) => e.card.id === c.id);
            return (
              <li key={c.id}>
                <button className="card-button" onClick={() => actions.inspect(c)} aria-label={`Details for ${c.name}`}><CardImage card={c} /></button>
                {!partners && (inDeck
                  ? <button className="quiet" onClick={() => actions.setQty(c, 0)} aria-label={`Remove ${c.name}`}>Remove</button>
                  : <button onClick={() => actions.add(c)} aria-label={`Add ${c.name}`}>Add</button>)}
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
