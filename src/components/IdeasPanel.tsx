import { useState } from 'react';
import type { Actions, ProfileState } from '../App';
import type { Deck } from '../lib/types';
import { CardRow, Note, percent } from './ui';

interface Props { deck: Deck; actions: Actions; state: ProfileState; theme: string; setTheme: (t: string) => void; retry: () => void }

export function IdeasPanel({ deck, actions, state, theme, setTheme, retry }: Props) {
  const [section, setSection] = useState('');
  const [hide, setHide] = useState(false);
  const [themes, setThemes] = useState(state.profile?.themes ?? []);
  // Theme pages may list no themes of their own, so keep the commander's.
  if (!theme && state.profile?.themes.length && state.profile.themes !== themes) setThemes(state.profile.themes);

  const { profile, status } = state;
  const current = profile?.sections.find((s) => s.title === section) ?? profile?.sections.find((s) => s.title === 'Top Cards') ?? profile?.sections[0];
  const running = new Set(deck.entries.map((e) => e.card.id));
  const ideas = current?.ideas.filter((i) => !hide || !running.has(i.card.id)) ?? [];

  return (
    <>
      {profile && <p className="row-note">From {profile.decks ? `${profile.decks.toLocaleString()} decks on ` : ''}<a href={profile.url} target="_blank" rel="noreferrer">EDHREC</a>. Synergy is how much more often a card appears with this commander than elsewhere.</p>}
      <div className="filters">
        {themes.length > 0 && (
          <select aria-label="Theme" value={theme} onChange={(e) => setTheme(e.target.value)}>
            <option value="">All themes</option>{themes.map((t) => <option key={t.slug} value={t.slug}>{t.name}{t.count ? ` (${t.count.toLocaleString()})` : ''}</option>)}
          </select>
        )}
        {profile && profile.sections.length > 0 && (
          <select aria-label="Section" value={current?.title} onChange={(e) => setSection(e.target.value)}>
            {profile.sections.map((s) => <option key={s.title}>{s.title}</option>)}
          </select>
        )}
      </div>
      {profile && <label className="check"><input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />Hide cards already in my deck</label>}
      {status === 'loading' && <Note>Loading EDHREC data…</Note>}
      {status === 'missing' && <Note>EDHREC has no page for {theme ? 'this theme' : 'this commander'} yet. Suggestions under Balance and Lands still work, using Scryfall's popularity data.</Note>}
      {status === 'error' && <><Note tone="bad">{state.message} Suggestions under Balance and Lands still work, using Scryfall's popularity data.</Note><button onClick={retry}>Try again</button></>}
      {status === 'ready' && !ideas.length && <Note>You run everything in this section.</Note>}
      <ul>
        {ideas.map((i) => (
          <CardRow key={i.card.id} card={i.card} deck={deck} actions={actions}
            note={`In ${percent(i.inclusion)} of decks, ${i.synergy >= 0 ? '+' : ''}${percent(i.synergy)} synergy`} />
        ))}
      </ul>
    </>
  );
}
