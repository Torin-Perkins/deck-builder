import { useState } from 'react';
import type { Actions } from '../App';
import type { Stats } from '../lib/analysis';
import { planLands } from '../lib/lands';
import { ROLE_INFO, rolesOf } from '../lib/roles';
import { isLand, primaryType, ROLES, TYPES, type Deck, type Entry, type Role } from '../lib/types';
import { CardImage, Cost, Note } from './ui';

type Group = 'type' | 'role' | 'mv' | 'color';
type View = 'stacks' | 'grid' | 'list';
const COLOR_NAMES: Record<string, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };

function groupBy(entries: Entry[], by: Group): [string, Entry[]][] {
  const order: string[] =
    by === 'type' ? [...TYPES, 'Other']
    : by === 'role' ? [...ROLES.map((r) => ROLE_INFO[r].label), 'No role detected', 'Land']
    : by === 'mv' ? ['0', '1', '2', '3', '4', '5', '6', '7+', 'Land']
    : [...Object.values(COLOR_NAMES), 'Multicolor', 'Colorless', 'Land'];
  const groups = new Map<string, Entry[]>(order.map((k) => [k, []]));
  for (const e of entries) {
    let key: string;
    if (by === 'type') key = primaryType(e.card);
    else if (isLand(e.card)) key = 'Land';
    else if (by === 'role') key = rolesOf(e)[0] ? ROLE_INFO[rolesOf(e)[0]].label : 'No role detected';
    else if (by === 'mv') key = e.card.cmc >= 7 ? '7+' : String(Math.floor(e.card.cmc));
    else key = e.card.colors.length > 1 ? 'Multicolor' : e.card.colors.length ? COLOR_NAMES[e.card.colors[0]] : 'Colorless';
    groups.get(key)!.push(e);
  }
  const byCost = (a: Entry, b: Entry) => a.card.cmc - b.card.cmc || a.card.name.localeCompare(b.card.name);
  return [...groups].filter(([, list]) => list.length).map(([k, list]) => [k, list.sort(byCost)]);
}

const Choice = <T extends string>({ label, value, options, set }: { label: string; value: T; options: [T, string][]; set: (v: T) => void }) => (
  <label className="choice">{label}
    <select value={value} onChange={(e) => set(e.target.value as T)}>
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  </label>
);

interface Props { deck: Deck; stats: Stats; actions: Actions; showRole: (role: Role) => void; showLands: () => void }

export function DeckView({ deck, stats, actions, showRole, showLands }: Props) {
  const [group, setGroup] = useState<Group>('type');
  const [view, setView] = useState<View>('stacks');
  const groups = groupBy(deck.entries, group);
  const landGap = planLands(deck).recommended - stats.lands;
  const gaps = stats.roles.filter((r) => r.count < r.min);

  return (
    <>
      <div className="lead">
        <div className="commanders">
          {deck.commanders.map((c) => (
            <button key={c.id} className="card-button" onClick={() => actions.inspect(c)} aria-label={`${c.name}, commander`}><CardImage card={c} lazy={false} /></button>
          ))}
        </div>
        <div className="lead-text">
          <h1>{deck.commanders.map((c) => c.name.split(' // ')[0]).join(' & ')}</h1>
          {stats.issues.length > 0 && (
            <div className="issues" role="status">
              <strong>{stats.issues.length === 1 ? '1 rules problem' : `${stats.issues.length} rules problems`}</strong>
              <ul>{stats.issues.slice(0, 5).map((i) => <li key={i}>{i}</li>)}{stats.issues.length > 5 && <li>and {stats.issues.length - 5} more</li>}</ul>
            </div>
          )}
          {(landGap > 1 || gaps.length > 0) && (
            <div className="needs">
              <strong>Still needs</strong>
              <ul>
                {landGap > 1 && <li><button onClick={showLands}>Lands <b>+{landGap}</b></button></li>}
                {gaps.map((r) => <li key={r.role}><button onClick={() => showRole(r.role)}>{ROLE_INFO[r.role].label} <b>+{r.min - r.count}</b></button></li>)}
              </ul>
            </div>
          )}
          <div className="view-options">
            <Choice label="View" value={view} set={setView} options={[['stacks', 'Stacks'], ['grid', 'Grid'], ['list', 'List']]} />
            <Choice label="Group by" value={group} set={setGroup} options={[['type', 'Type'], ['role', 'Role'], ['mv', 'Mana value'], ['color', 'Color']]} />
          </div>
        </div>
      </div>

      {!deck.entries.length && <Note>Your deck is empty. Search under Add, or open Ideas to see what other {deck.commanders[0]?.name.split(',')[0]} players run.</Note>}
      <div className={`groups ${view}`}>
        {groups.map(([name, entries]) => (
          <section key={name}>
            <h2>{name} <span>{entries.reduce((n, e) => n + e.qty, 0)}</span></h2>
            <ul>
              {entries.map((e) => (
                <li key={e.card.id}>
                  <button className={view === 'list' ? 'list-line' : 'card-button'} onClick={() => actions.inspect(e.card)} aria-label={`${e.card.name}${e.qty > 1 ? `, ${e.qty} copies` : ''}`}>
                    {view === 'list'
                      ? <><span className="line-qty">{e.qty}</span><span>{e.card.name}</span><Cost cost={e.card.manaCost} /></>
                      : <><CardImage card={e.card} />{e.qty > 1 && <span className="qty">{e.qty}×</span>}</>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
