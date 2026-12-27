import { useEffect, useMemo, useRef, useState } from 'react';
import type { Actions } from '../App';
import { deckIdentity, type RoleCount, type Stats } from '../lib/analysis';
import { allIdeas, type Idea, type Profile } from '../lib/edhrec';
import { detectRoles, ROLE_INFO, rolesOf } from '../lib/roles';
import { identityFilter, search } from '../lib/scryfall';
import { isLand, TYPES, type Card, type Deck, type Role } from '../lib/types';
import { CardRow, Note, percent } from './ui';

interface Props { deck: Deck; stats: Stats; actions: Actions; profile: Profile | null; open: Role | null; setOpen: (r: Role | null) => void }

export function BalancePanel({ deck, stats, actions, profile, open, setOpen }: Props) {
  // Arriving from "Still needs" should land on the role, not the top of the panel.
  const openRow = useRef<HTMLLIElement>(null);
  useEffect(() => { openRow.current?.scrollIntoView({ block: 'nearest' }); }, [open]);
  const ideas = useMemo(() => allIdeas(profile), [profile]);
  const { interaction } = stats;
  const verdict = interaction.count < interaction.min
    ? `Most decks want ${interaction.min} to ${interaction.max}. You're ${interaction.min - interaction.count} short.`
    : interaction.count > interaction.max ? `That's a lot. Most decks want ${interaction.min} to ${interaction.max}, so check you can still advance your own plan.`
    : 'A healthy amount for most tables.';

  return (
    <>
      <section>
        <h2>Interaction</h2>
        <p className="figure">{interaction.count} <span>cards that answer opponents</span></p>
        <p className="row-note">{verdict} This counts removal, board wipes and counterspells, each card once.</p>
      </section>

      <section>
        <h2>Roles</h2>
        <p className="row-note">Open a role to see its cards and suggestions. The two ticks on each bar mark the usual range. Roles are read from rules text, so correct any card by opening it.</p>
        <ul className="role-list">
          {stats.roles.map((r) => (
            <li key={r.role} ref={open === r.role ? openRow : undefined}>
              <RoleBar r={r} open={open === r.role} toggle={() => setOpen(open === r.role ? null : r.role)} />
              {open === r.role && <RoleDetail r={r} deck={deck} actions={actions} ideas={ideas} />}
            </li>
          ))}
        </ul>
      </section>

      <Curve stats={stats} actions={actions} />
      <Types stats={stats} profile={profile} />

      <section>
        <h2>Game Changers</h2>
        <p className="row-note">
          {stats.gameChangers.length === 0 ? 'None, which fits brackets 1 and 2.'
            : stats.gameChangers.length <= 3 ? `${stats.gameChangers.length}, which puts the deck in bracket 3 or higher: ${stats.gameChangers.map((c) => c.name).join(', ')}.`
            : `${stats.gameChangers.length}, which puts the deck in bracket 4 or 5: ${stats.gameChangers.map((c) => c.name).join(', ')}.`}
          {' '}Combos and mass land destruction also affect the bracket and aren't checked here.
        </p>
      </section>
      <Cuts deck={deck} stats={stats} actions={actions} ideas={ideas} />
    </>
  );
}

function RoleBar({ r, open, toggle }: { r: RoleCount; open: boolean; toggle: () => void }) {
  const scale = Math.max(18, r.count, r.max);
  const short = r.min - r.count;
  return (
    <button className="role-bar" aria-expanded={open} onClick={toggle}>
      <span className="role-name">{ROLE_INFO[r.role].label}</span>
      <span className="role-gap" data-short={short > 0}>{short > 0 ? `add ${short}` : r.count > r.max ? 'above usual' : ''}</span>
      <span className="role-count">{r.count}</span>
      <span className="bar">
        <span className="bar-fill" style={{ width: percent(r.count / scale) }} />
        <span className="bar-range" style={{ left: percent(r.min / scale), width: percent((r.max - r.min) / scale) }} />
      </span>
    </button>
  );
}

function RoleDetail({ r, deck, actions, ideas }: { r: RoleCount; deck: Deck; actions: Actions; ideas: Idea[] }) {
  const info = ROLE_INFO[r.role];
  const [extra, setExtra] = useState<Card[]>([]);
  const [error, setError] = useState('');
  const identity = deckIdentity(deck).join('');
  // Freeze which cards are on offer while open, so a row can switch to "Remove" rather than vanish.
  const [had] = useState(() => new Set(deck.entries.map((e) => e.card.id)));
  const fits = ideas.filter((i) => !had.has(i.card.id) && detectRoles(i.card).includes(r.role)).slice(0, 10);
  const thin = fits.length < 6;

  useEffect(() => {
    if (!thin) return;
    let live = true;
    search(`${identityFilter(deckIdentity(deck))} -t:land ${info.query}`).then(
      ({ cards }) => live && setExtra(cards),
      (e: Error) => live && setError(e.message),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thin, r.role, identity]);

  const shown = new Set(fits.map((i) => i.card.id));
  const more = thin ? extra.filter((c) => !had.has(c.id) && !shown.has(c.id)).slice(0, 10 - fits.length) : [];
  return (
    <div className="role-detail">
      <p className="row-note">{info.help}.</p>
      <label className="target">Aim for at least
        <input type="number" min={0} max={60} value={r.min} onChange={(e) => {
          const n = Math.max(0, Math.min(60, Math.round(Number(e.target.value) || 0)));
          actions.update((d) => ({ ...d, targets: { ...d.targets, [r.role]: n } }));
        }} />
      </label>
      {r.entries.length > 0 && <>
        <h3>In your deck</h3>
        <p className="name-list">{r.entries.map((e) => <button key={e.card.id} className="quiet" onClick={() => actions.inspect(e.card)}>{e.card.name.split(' // ')[0]}</button>)}</p>
      </>}
      <h3>Suggestions</h3>
      {error && <Note tone="bad">{error}</Note>}
      {!error && !fits.length && !more.length && <Note>{extra.length ? 'You already run the popular options.' : 'Looking for cards…'}</Note>}
      <ul>
        {fits.map((i) => <CardRow key={i.card.id} card={i.card} deck={deck} actions={actions} note={`In ${percent(i.inclusion)} of decks with this commander`} />)}
        {more.map((c) => <CardRow key={c.id} card={c} deck={deck} actions={actions} note="Popular across Commander" />)}
      </ul>
    </div>
  );
}

function Curve({ stats, actions }: { stats: Stats; actions: Actions }) {
  const [picked, setPicked] = useState<number | null>(null);
  const most = Math.max(1, ...stats.curve.map((c) => c.cards.length));
  const shown = picked === null ? null : stats.curve[picked];
  return (
    <section>
      <h2>Mana curve</h2>
      <div className="curve">
        {stats.curve.map((c) => (
          <button key={c.mv} aria-pressed={picked === c.mv} onClick={() => setPicked(picked === c.mv ? null : c.mv)}
            title={`${c.cards.length} at mana value ${c.label}`} aria-label={`Mana value ${c.label}: ${c.cards.length} cards`}>
            <span className="col"><span className="col-value">{c.cards.length || ''}</span><span className="col-bar" style={{ height: `${(c.cards.length / most) * 100}%` }} /></span>
            <span className="col-label">{c.label}</span>
          </button>
        ))}
      </div>
      {shown ? (
        shown.cards.length
          ? <p className="name-list">{shown.cards.map((c, i) => <button key={i} className="quiet" onClick={() => actions.inspect(c)}>{c.name.split(' // ')[0]}</button>)}</p>
          : <p className="row-note">Nothing at mana value {shown.label}.</p>
      ) : <p className="row-note">Nonland cards by mana value. Select a column to see its cards.</p>}
    </section>
  );
}

function Types({ stats, profile }: { stats: Stats; profile: Profile | null }) {
  const averages = profile?.averages ?? {};
  const compare = Object.keys(averages).length > 0;
  return (
    <section>
      <h2>Card types</h2>
      <table>
        <thead><tr><th scope="col">Type</th><th scope="col">Yours</th>{compare && <th scope="col">EDHREC average</th>}</tr></thead>
        <tbody>{TYPES.filter((t) => stats.types[t] || averages[t]).map((t) => (
          <tr key={t}><th scope="row">{t}</th><td>{stats.types[t] ?? 0}</td>{compare && <td>{averages[t] !== undefined ? Math.round(averages[t]!) : ''}</td>}</tr>
        ))}</tbody>
      </table>
      {stats.mdfcs > 0 && <p className="row-note">Listed by front side. {stats.mdfcs} more {stats.mdfcs === 1 ? 'card counts' : 'cards count'} toward your lands as MDFCs.</p>}
    </section>
  );
}

function Cuts({ deck, stats, actions, ideas }: { deck: Deck; stats: Stats; actions: Actions; ideas: Idea[] }) {
  if (stats.total <= 100) return null;
  const played = new Map(ideas.map((i) => [i.card.id, i.inclusion]));
  const surplus = new Set(stats.roles.filter((r) => r.count > r.max).map((r) => r.role));
  const list = deck.entries
    .filter((e) => !isLand(e.card))
    .map((e) => {
      const roles = rolesOf(e);
      const inclusion = played.get(e.card.id);
      const score = (inclusion ?? 0) * 10 + (roles.length ? 2 : 0) - (roles.length && roles.every((r) => surplus.has(r)) ? 2 : 0) - e.card.cmc * 0.4;
      const why = [
        ideas.length ? (inclusion === undefined ? 'Rarely played with this commander' : `In ${percent(inclusion)} of decks with this commander`) : '',
        roles.length ? '' : 'no supporting role detected',
        `mana value ${e.card.cmc}`,
      ].filter(Boolean).join(', ');
      return { card: e.card, score, why };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, Math.min(15, stats.total - 100 + 5));
  return (
    <section>
      <h2>Possible cuts</h2>
      <p className="row-note">You're {stats.total - 100} over. These are the least played, least flexible or most expensive cards here. Keep any that drive your plan.</p>
      <ul>{list.map((x) => <CardRow key={x.card.id} card={x.card} deck={deck} actions={actions} note={x.why} cut />)}</ul>
    </section>
  );
}
