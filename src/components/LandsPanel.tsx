import { useEffect, useMemo, useState } from 'react';
import type { Actions } from '../App';
import { withQty } from '../App';
import { deckIdentity, type Stats } from '../lib/analysis';
import { allIdeas, type Profile } from '../lib/edhrec';
import { BASICS, colorNeeds, entersTapped, planLands, sourcesOf, splitBasics } from '../lib/lands';
import { fetchCards, identityFilter, search } from '../lib/scryfall';
import { countsAsLand, isBasic, isLandMdfc, type Card, type Color, type Deck } from '../lib/types';
import { CardRow, Note, percent, Symbol } from './ui';

const COLOR_NAMES: Record<Color, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };

export function LandsPanel({ deck, stats, actions, profile, loading }: { deck: Deck; stats: Stats; actions: Actions; profile: Profile | null; loading: boolean }) {
  const identity = deckIdentity(deck);
  const plan = planLands(deck);
  const needs = colorNeeds(deck);
  const split = splitBasics(deck, plan.recommended);
  const [status, setStatus] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [popular, setPopular] = useState<Card[]>([]);
  const [error, setError] = useState('');
  const [had] = useState(() => new Set(deck.entries.map((e) => e.card.id)));

  const played = useMemo(() => new Map(allIdeas(profile).filter((i) => countsAsLand(i.card)).map((i) => [i.card.id, i])), [profile]);
  useEffect(() => {
    if (loading) return;
    let live = true;
    search(`${identityFilter(identity)} t:land -t:basic${maxPrice && ` usd<=${maxPrice}`}`).then(
      ({ cards }) => { if (live) { setPopular(cards); setError(''); } },
      (e: Error) => live && setError(e.message),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity.join(''), loading, maxPrice]);

  // Lands that fix more colors come first, then what this commander's players run, then untapped ones.
  const limit = maxPrice ? Number(maxPrice) : Infinity;
  const suggestions = [...new Map([...[...played.values()].map((i) => i.card), ...popular].map((c) => [c.id, c])).values()]
    .filter((c) => !had.has(c.id) && countsAsLand(c) && !isBasic(c) && c.legal && (c.price ?? (maxPrice ? Infinity : 0)) <= limit)
    .map((card) => {
      const colors = sourcesOf(card, identity);
      const inclusion = played.get(card.id)?.inclusion ?? 0;
      const short = colors.filter((c) => needs.some((n) => n.color === c && n.lands + n.other / 2 < n.needed)).length;
      return { card, colors, inclusion, score: inclusion * 5 + colors.length + short * 0.5 - (entersTapped(card) ? 1.5 : 0) };
    })
    .filter((s) => identity.length < 2 || isLandMdfc(s.card) || s.colors.length > 1 || s.inclusion > 0.15)
    .sort((a, b) => b.score - a.score)
    .slice(0, 20);

  const applied = Object.entries(BASICS).every(([c, name]) =>
    (deck.entries.find((e) => e.card.name === name)?.qty ?? 0) === (split[c as Color | 'C'] ?? 0));
  const splitText = Object.entries(split).map(([c, n]) => `${n} ${BASICS[c as Color | 'C']}`).join(', ');
  async function applyBasics() {
    setStatus('');
    try {
      const { cards } = await fetchCards([...identity.map((c) => BASICS[c]), ...(identity.length ? [] : [BASICS.C])]);
      const wanted = new Map(Object.entries(split).map(([c, n]) => [BASICS[c as Color | 'C'], n]));
      actions.update((d) => cards.reduce((next, card) => withQty(next, card, wanted.get(card.name) ?? 0), d));
    } catch (e) {
      setStatus((e as Error).message);
    }
  }

  const gap = plan.recommended - plan.current;
  return (
    <>
      <section>
        <h2>Land count</h2>
        <p className="figure">{plan.current} <span>of about {plan.recommended} recommended</span></p>
        <p className="row-note">
          {plan.estimated
            ? 'This assumes a typical deck until you have 25 nonland cards. After that it uses your real curve.'
            : `Based on an average mana value of ${plan.averageMv.toFixed(2)} and roughly ${plan.cheap} cheap ramp and draw spells${Math.abs(gap) < 2 ? '. You\'re on target.' : gap > 0 ? `. Add ${gap} more.` : `. You could trim ${-gap}.`}`}
        </p>
        {stats.mdfcs > 0 && <p className="row-note">Includes {stats.mdfcs} {stats.mdfcs === 1 ? 'spell' : 'spells'} with a land on the back.</p>}
        {splitText && !applied && <>
          <p>To fill the rest with basics: <strong>{splitText}</strong></p>
          {identity.length > 1 && <p className="row-note">Add nonbasic lands from the list below first. This split adjusts to what they produce.</p>}
          <button className="primary" onClick={applyBasics}>Set my basics to this</button>
        </>}
        {status && <Note tone="bad">{status}</Note>}
      </section>

      {needs.length > 0 && (
        <section>
          <h2>Color sources</h2>
          <p className="row-note">The mark shows how many sources you'd want to cast your hardest card in each color on time.</p>
          <ul className="sources">
            {needs.map((n) => {
              const have = n.lands + n.other / 2;
              const scale = Math.max(40, n.lands + n.other);
              return (
                <li key={n.color}>
                  <Symbol s={n.color} />
                  <div>
                    <p><strong>{COLOR_NAMES[n.color]}</strong> {n.lands} {n.lands === 1 ? 'land' : 'lands'}{n.other > 0 && `, ${n.other} other`}{n.needed > 0 && (have >= n.needed ? ', enough' : `, want ${n.needed}`)}</p>
                    <span className="bar"><span className="bar-fill" data-color={n.color} style={{ width: percent(n.lands / scale) }} /><span className="bar-fill faint" data-color={n.color} style={{ width: percent(n.other / scale) }} />
                      {n.needed > 0 && <span className="bar-mark" style={{ left: percent(n.needed / scale) }} />}</span>
                    {n.driver && have < n.needed && <p className="row-note">Hardest to cast: {n.driver.name.split(' // ')[0]}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="row-note">Paler bars are mana rocks and creatures, which count as half a source because they can be removed.</p>
        </section>
      )}

      <section>
        <div className="section-head"><h2>Suggested lands</h2>
          <select aria-label="Price limit" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)}>
            <option value="">Any price</option>{[1, 2, 5, 10, 25].map((p) => <option key={p} value={p}>Up to ${p}</option>)}
          </select>
        </div>
        {error && <Note tone="bad">{error}</Note>}
        {!suggestions.length && !error && <Note>{loading || !popular.length ? 'Looking for lands…' : 'You already run the popular options at this price.'}</Note>}
        <ul>
          {suggestions.map((s) => (
            <CardRow key={s.card.id} card={s.card} deck={deck} actions={actions} note={<>
              {s.colors.length ? s.colors.map((c) => <Symbol key={c} s={c} />) : 'Utility'}
              {isLandMdfc(s.card) && ' spell or land'}{entersTapped(s.card) && ' enters tapped'}{s.inclusion > 0 && `, in ${percent(s.inclusion)} of decks`}{s.card.price !== undefined && `, $${s.card.price.toFixed(2)}`}
            </>} />
          ))}
        </ul>
      </section>
    </>
  );
}
