import { useEffect, useRef, useState } from 'react';
import type { Actions } from '../App';
import { canPair, deckIdentity, mayPair } from '../lib/analysis';
import { commanderKeywords, isAdvanced, keywordQuery, nameQuery } from '../lib/keywords';
import { ROLE_INFO } from '../lib/roles';
import { identityFilter, search } from '../lib/scryfall';
import { ROLES, TYPES, type Card, type Deck, type Role } from '../lib/types';
import { CardImage, Note } from './ui';

const PARTNERS = 'f:commander is:commander (keyword:partner or o:"friends forever" or t:background or o:"choose a background" or o:"doctor\'s companion" or t:"time lord")';

interface Group { title: string; cards: Card[] }

export function AddPanel({ deck, actions }: { deck: Deck; actions: Actions }) {
  const [text, setText] = useState('');
  const [type, setType] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [maxPrice, setMaxPrice] = useState('');
  const [partners, setPartners] = useState(false);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = useRef(0);

  const words = text.trim();
  const filters = [
    partners ? PARTNERS : identityFilter(deckIdentity(deck)),
    type && `t:${type.toLowerCase()}`, role && ROLE_INFO[role].query, maxPrice && `usd<=${maxPrice}`,
  ].filter(Boolean).join(' ');
  const suggested = commanderKeywords(deck.commanders);

  useEffect(() => {
    const id = ++run.current;
    const live = () => id === run.current;
    const find = async (query: string) => {
      const { cards, total } = await search(`${filters} ${query}`.trim());
      return { total, cards: partners ? cards.filter((c) => canPair(deck.commanders[0], c)) : cards };
    };
    const timer = setTimeout(async () => {
      setBusy(true);
      setError('');
      try {
        if (!words || isAdvanced(words)) {
          const { cards, total } = await find(words);
          const count = partners ? cards.length : total;
          if (live()) setGroups([{ title: `${count.toLocaleString()} ${count === 1 ? 'card' : 'cards'}${partners ? ' can join your commander' : words ? ' found' : ' in your colors, most played first'}`, cards }]);
          return;
        }
        // One request covers names, rules text, types and themes. Results stop at 175, so look up
        // names separately only when there are more than that and a name could be cut off.
        const all = await find(words.length > 2 ? `((${nameQuery(words)}) or ${keywordQuery(words)})` : nameQuery(words));
        if (!live()) return;
        const parts = words.toLowerCase().split(/\s+/);
        const named = (c: Card) => parts.every((w) => c.name.toLowerCase().includes(w));
        const group = (names: Card[]) => {
          const seen = new Set(names.map((c) => c.id));
          setGroups([
            { title: `Named "${words}"`, cards: names },
            { title: `Keyword or theme "${words}", most played first`, cards: all.cards.filter((c) => !seen.has(c.id)) },
          ]);
        };
        group(all.cards.filter(named));
        if (all.total > 175) {
          const names = await find(nameQuery(words));
          if (live()) group(names.cards);
        }
      } catch (e) {
        if (live()) setError((e as Error).message);
      } finally {
        if (live()) setBusy(false);
      }
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, words, partners]);

  const shown = groups?.filter((g) => g.cards.length) ?? [];
  return (
    <>
      <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Card name, keyword or theme" aria-label="Search cards by name, keyword or theme" />
      {suggested.length > 0 && !partners && (
        <div className="needs">
          <p className="row-note">Keywords from your commander</p>
          <ul>
            {suggested.map((k) => <li key={k}><button aria-pressed={words === k} onClick={() => setText(words === k ? '' : k)}>{k}</button></li>)}
          </ul>
        </div>
      )}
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
        {error ? <Note tone="bad">{error}</Note>
          : !groups ? <Note>Loading cards…</Note>
          : !shown.length && <Note>{busy ? 'Searching…' : 'No legal cards match. Try another word or fewer filters.'}</Note>}
        {!error && partners && shown.length > 0 && <p className="row-note">Open a card to add it to your command zone.</p>}
        {!error && shown.map((g) => (
          <section key={g.title} className="result-group">
            <h3>{g.title}</h3>
            <ul className="result-grid">
              {g.cards.slice(0, 60).map((c) => {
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
          </section>
        ))}
      </div>
    </>
  );
}
