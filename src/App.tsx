import { useCallback, useEffect, useMemo, useState } from 'react';
import { analyze } from './lib/analysis';
import { fetchProfile, type Profile } from './lib/edhrec';
import { loadDecks, saveDecks } from './lib/storage';
import type { Card, Deck, Role } from './lib/types';
import { AddPanel } from './components/AddPanel';
import { AdvisorPanel } from './components/AdvisorPanel';
import { BalancePanel } from './components/BalancePanel';
import { CardDialog } from './components/CardDialog';
import { DeckView } from './components/DeckView';
import { IdeasPanel } from './components/IdeasPanel';
import { LandsPanel } from './components/LandsPanel';
import { ListDialog } from './components/ListDialog';
import { Start } from './components/Start';

const TABS = ['Add', 'Balance', 'Lands', 'Ideas', 'Advisor'] as const;
type Tab = (typeof TABS)[number];

export interface Actions {
  add: (card: Card, qty?: number) => void;
  setQty: (card: Card, qty: number) => void;
  update: (change: (deck: Deck) => Deck) => void;
  inspect: (card: Card) => void;
}
export type ProfileState = { status: 'loading' | 'ready' | 'missing' | 'error'; profile: Profile | null; message?: string };

export function withQty(deck: Deck, card: Card, qty: number): Deck {
  const at = deck.entries.findIndex((e) => e.card.id === card.id);
  if (at < 0) return qty > 0 ? { ...deck, entries: [...deck.entries, { card, qty }] } : deck;
  const entries = deck.entries.flatMap((e, i) => (i !== at ? [e] : qty > 0 ? [{ ...e, qty }] : []));
  return { ...deck, entries };
}

export function App() {
  const [decks, setDecks] = useState<Deck[]>(loadDecks);
  const [openId, setOpenId] = useState<string | null>(() => (location.hash.slice(1) || null));
  const [saved, setSaved] = useState(true);
  const deck = decks.find((d) => d.id === openId) ?? null;

  useEffect(() => setSaved(saveDecks(decks)), [decks]);
  useEffect(() => {
    const sync = () => setOpenId(location.hash.slice(1) || null);
    addEventListener('hashchange', sync);
    return () => removeEventListener('hashchange', sync);
  }, []);
  const open = (id: string | null) => { location.hash = id ?? ''; setOpenId(id); };

  const update = useCallback((change: (deck: Deck) => Deck) => {
    setDecks((all) => all.map((d) => (d.id === openId ? { ...change(d), updated: Date.now() } : d)));
  }, [openId]);

  return (
    <>
      {!saved && <p className="banner" role="alert">Your browser won't save any more decks here. Export this one to keep it, or delete a deck you don't need.</p>}
      {deck ? (
        <Builder key={deck.id} deck={deck} update={update} close={() => open(null)} />
      ) : (
        <Start
          decks={decks}
          open={open}
          create={(d) => { setDecks((all) => [d, ...all]); open(d.id); }}
          remove={(id) => setDecks((all) => all.filter((d) => d.id !== id))}
        />
      )}
    </>
  );
}

function Builder({ deck, update, close }: { deck: Deck; update: Actions['update']; close: () => void }) {
  const [tab, setTab] = useState<Tab>('Add');
  const [mobile, setMobile] = useState<'deck' | 'tools'>('deck');
  const [inspected, setInspected] = useState<Card | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [theme, setTheme] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ProfileState>({ status: 'loading', profile: null });
  const stats = useMemo(() => analyze(deck), [deck]);

  const commanderKey = deck.commanders.map((c) => c.id).join('+');
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, status: 'loading' }));
    fetchProfile(deck.commanders, theme || undefined).then(
      (profile) => live && setState({ status: profile ? 'ready' : 'missing', profile }),
      (e: Error) => live && setState({ status: 'error', profile: null, message: e.message }),
    );
    return () => { live = false; };
    // Depends on who the commanders are, not on every deck edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commanderKey, theme, attempt]);

  const actions: Actions = useMemo(() => ({
    update,
    inspect: setInspected,
    setQty: (card, qty) => update((d) => withQty(d, card, qty)),
    add: (card, qty = 1) => update((d) => withQty(d, card, (d.entries.find((e) => e.card.id === card.id)?.qty ?? 0) + qty)),
  }), [update]);

  const shared = { deck, stats, actions };
  return (
    <div className="builder" data-mobile={mobile}>
      <header className="topbar">
        <button className="quiet" onClick={close}>All decks</button>
        <input
          className="deck-name" aria-label="Deck name" value={deck.name}
          onChange={(e) => update((d) => ({ ...d, name: e.target.value }))}
        />
        <dl className="totals">
          <div data-state={stats.total === 100 ? 'good' : stats.total > 100 ? 'bad' : ''}><dt>Cards</dt><dd>{stats.total}<small>/100</small></dd></div>
          <div><dt>Lands</dt><dd>{stats.lands}</dd></div>
          <div><dt>Interaction</dt><dd>{stats.interaction.count}</dd></div>
          <div><dt>Avg. mana value</dt><dd>{stats.averageMv.toFixed(2)}</dd></div>
          <div><dt>Price</dt><dd>${Math.round(stats.price).toLocaleString()}</dd></div>
        </dl>
        <button onClick={() => setListOpen(true)}>Import / export</button>
      </header>

      <main className="table"><DeckView
        {...shared}
        showRole={(r) => { setRole(r); setTab('Balance'); setMobile('tools'); }}
        showLands={() => { setTab('Lands'); setMobile('tools'); }}
      /></main>

      <aside className="tools" aria-label="Deck tools">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t} role="tab" id={`tab-${t}`} aria-selected={t === tab} aria-controls="tool-panel" onClick={() => setTab(t)}>{t}</button>
          ))}
        </div>
        <div className="panel" role="tabpanel" id="tool-panel" aria-labelledby={`tab-${tab}`}>
          {tab === 'Add' && <AddPanel {...shared} />}
          {tab === 'Balance' && <BalancePanel {...shared} profile={state.profile} open={role} setOpen={setRole} />}
          {tab === 'Lands' && <LandsPanel {...shared} profile={state.profile} loading={state.status === 'loading'} />}
          {tab === 'Ideas' && <IdeasPanel {...shared} state={state} theme={theme} setTheme={setTheme} retry={() => setAttempt((n) => n + 1)} />}
          {tab === 'Advisor' && <AdvisorPanel {...shared} />}
        </div>
      </aside>

      <nav className="mobile-nav" aria-label="View">
        <button aria-pressed={mobile === 'deck'} onClick={() => setMobile('deck')}>Deck</button>
        <button aria-pressed={mobile === 'tools'} onClick={() => setMobile('tools')}>Tools</button>
      </nav>

      {inspected && <CardDialog card={inspected} {...shared} close={() => setInspected(null)} />}
      {listOpen && <ListDialog deck={deck} update={update} close={() => setListOpen(false)} />}
    </div>
  );
}

