import { useState } from 'react';
import type { Actions } from '../App';
import { formatDecklist, parseDecklist } from '../lib/decklist';
import { fetchCards } from '../lib/scryfall';
import { nameKey, type Deck } from '../lib/types';
import { Dialog, Note } from './ui';

export function ListDialog({ deck, update, close }: { deck: Deck; update: Actions['update']; close: () => void }) {
  const [text, setText] = useState(() => formatDecklist(deck));
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function apply() {
    setBusy(true);
    setStatus('Looking up cards…');
    try {
      const list = parseDecklist(text);
      const { cards, missing } = await fetchCards([...list.commanders, ...list.main.map((l) => l.name)]);
      const byKey = new Map(cards.map((c) => [nameKey(c.name), c]));
      const commanders = list.commanders.flatMap((n) => byKey.get(nameKey(n)) ?? []);
      update((d) => ({
        ...d,
        commanders: commanders.length ? commanders : d.commanders,
        entries: list.main.flatMap((l) => {
          const card = byKey.get(nameKey(l.name));
          return card ? [{ card, qty: l.qty, roles: d.entries.find((e) => e.card.id === card.id)?.roles }] : [];
        }),
      }));
      setStatus(missing.length ? `Deck updated, without cards Scryfall doesn't recognize: ${missing.join(', ')}` : 'Deck updated.');
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('Copied.');
    } catch {
      setStatus('Your browser blocked copying. Select the text and copy it yourself.');
    }
  }

  return (
    <Dialog label="Import or export" close={close} className="list-dialog">
      <h2>Import or export</h2>
      <p className="row-note">This is your deck as text. Copy it to use elsewhere, or edit it or paste another list over it and replace the deck.</p>
      <textarea rows={18} aria-label="Decklist" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="dialog-actions">
        <button className="primary" onClick={copy}>Copy list</button>
        <button onClick={apply} disabled={busy || !text.trim()}>Replace deck with this list</button>
      </div>
      {status && <Note>{status}</Note>}
    </Dialog>
  );
}
