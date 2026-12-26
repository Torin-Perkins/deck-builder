import { useEffect, useRef, useState, type FormEvent } from 'react';
import { canBeCommander } from '../lib/analysis';
import { parseDecklist } from '../lib/decklist';
import { topCommanders } from '../lib/edhrec';
import { fetchCards, search } from '../lib/scryfall';
import { newDeck } from '../lib/storage';
import { nameKey, type Card, type Deck, type Entry } from '../lib/types';
import { CardImage, Note } from './ui';

interface Props { decks: Deck[]; open: (id: string) => void; create: (deck: Deck) => void; remove: (id: string) => void }

export function Start({ decks, open, create, remove }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Card[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const run = useRef(0);

  useEffect(() => {
    const id = ++run.current;
    const words = query.trim().replace(/["\\]/g, '');
    const timer = setTimeout(async () => {
      setBusy(true);
      setError('');
      try {
        const byName = words.split(/\s+/).map((w) => `name:"${w}"`).join(' ');
        const cards = words
          ? (await search(`is:commander f:commander ${byName}`)).cards
          : await topCommanders().catch(async () => (await search('is:commander f:commander')).cards);
        if (id === run.current) setResults(cards.slice(0, 24));
      } catch (e) {
        if (id === run.current) setError((e as Error).message);
      } finally {
        if (id === run.current) setBusy(false);
      }
    }, query ? 350 : 0);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <main className="start">
      <h1>Who's leading your deck?</h1>
      <div className="start-search">
        <input type="search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search for a commander" aria-label="Search for a commander" />
        <button onClick={() => setImporting((v) => !v)} aria-expanded={importing}>Import a decklist</button>
      </div>
      {importing && <ImportNew create={create} />}

      {decks.length > 0 && (
        <section>
          <h2>Your decks</h2>
          <ul className="deck-shelf">
            {decks.map((d) => (
              <li key={d.id}>
                <button className="shelf-open" onClick={() => open(d.id)}>
                  {d.commanders[0]?.art && <img src={d.commanders[0].art} alt="" />}
                  <strong>{d.name || 'Untitled deck'}</strong>
                  <span>{d.commanders.length + d.entries.reduce((n, e) => n + e.qty, 0)} cards</span>
                </button>
                <button className="quiet" onClick={() => confirm(`Delete "${d.name}"? This can't be undone.`) && remove(d.id)} aria-label={`Delete ${d.name}`}>Delete</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-busy={busy}>
        <h2>{query.trim() ? 'Matching commanders' : 'Popular commanders'}</h2>
        {error && <Note tone="bad">{error}</Note>}
        {!error && results?.length === 0 && !busy && <Note>No commander matches "{query}". Try part of the name.</Note>}
        {!results && !error && <Note>Loading commanders…</Note>}
        <ul className="commander-grid">
          {!error && results?.map((c) => (
            <li key={c.id}><button className="card-button" onClick={() => create(newDeck([c]))} aria-label={`Build around ${c.name}`}><CardImage card={c} /></button></li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function ImportNew({ create }: { create: (d: Deck) => void }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [choose, setChoose] = useState<{ entries: Entry[]; options: Card[] } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const list = parseDecklist(text);
    setStatus('Looking up cards…');
    setChoose(null);
    try {
      const { cards, missing } = await fetchCards([...list.commanders, ...list.main.map((l) => l.name)]);
      const byKey = new Map(cards.map((c) => [nameKey(c.name), c]));
      const commanders = list.commanders.flatMap((n) => byKey.get(nameKey(n)) ?? []);
      const entries = list.main.flatMap((l) => {
        const card = byKey.get(nameKey(l.name));
        return card ? [{ card, qty: l.qty }] : [];
      });
      if (missing.length && !confirm(`Scryfall doesn't recognize these cards:\n\n${missing.join('\n')}\n\nImport the rest?`)) return setStatus('');
      if (commanders.length) return create({ ...newDeck(commanders), entries });
      const options = entries.map((x) => x.card).filter(canBeCommander);
      if (!options.length) return setStatus('That list has no card that can be a commander. Add one under a "Commander" line and try again.');
      setStatus('');
      setChoose({ entries, options });
    } catch (err) {
      setStatus((err as Error).message);
    }
  }

  return (
    <form className="import-new" onSubmit={submit}>
      <label htmlFor="list">Paste a list from Moxfield, Archidekt, Arena or a text file</label>
      <textarea id="list" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Commander\n1 Atraxa, Praetors\' Voice\n\nDeck\n1 Sol Ring\n1 Command Tower'} />
      <button className="primary" disabled={!text.trim()}>Import deck</button>
      {status && <Note>{status}</Note>}
      {choose && (
        <fieldset>
          <legend>Which card is the commander?</legend>
          {choose.options.map((c) => (
            <button type="button" key={c.id} onClick={() => create({ ...newDeck([c]), entries: choose.entries.filter((x) => x.card.id !== c.id) })}>{c.name}</button>
          ))}
        </fieldset>
      )}
    </form>
  );
}
