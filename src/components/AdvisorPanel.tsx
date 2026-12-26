import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Actions } from '../App';
import { askClaude, promptForChat, type Advice } from '../lib/advisor';
import type { Deck } from '../lib/types';
import { CardRow, Note } from './ui';

const KEY = 'deck-builder:anthropic-key';
const readKey = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
const STARTERS = ['What should I cut?', 'Is my mana base right?', 'Make it cheaper', 'How do I win games with this?'];

// Kept outside the component so switching tabs doesn't lose an answer that cost money.
const answers = new Map<string, Advice>();

export function AdvisorPanel({ deck, actions }: { deck: Deck; actions: Actions }) {
  const [key, setKey] = useState(readKey);
  const [draftKey, setDraftKey] = useState('');
  const [request, setRequest] = useState('');
  const [advice, setAdvice] = useState<Advice | null>(answers.get(deck.id) ?? null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  function storeKey(value: string) {
    setKey(value);
    try { value ? localStorage.setItem(KEY, value) : localStorage.removeItem(KEY); } catch { /* works for this visit */ }
  }
  async function ask(e: FormEvent) {
    e.preventDefault();
    const controller = (abort.current = new AbortController());
    setBusy(true);
    setMessage('');
    try {
      const result = await askClaude(deck, request, key, controller.signal);
      if (controller.signal.aborted) return;
      answers.set(deck.id, result);
      setAdvice(result);
    } catch (err) {
      if (!controller.signal.aborted) setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(promptForChat(deck, request));
      setMessage('Copied. Paste it into a chat at claude.ai.');
    } catch {
      setMessage('Your browser blocked copying.');
    }
  }

  return (
    <>
      <form className="ask" onSubmit={ask}>
        <label htmlFor="ask">Ask Claude about this deck</label>
        <textarea id="ask" rows={3} value={request} onChange={(e) => setRequest(e.target.value)} placeholder="Leave blank for a full review" />
        <div className="starters">{STARTERS.map((s) => <button type="button" className="quiet" key={s} onClick={() => setRequest(s)}>{s}</button>)}</div>
        <div className="dialog-actions">
          {key && !busy && <button className="primary">Ask Claude</button>}
          {busy && <button type="button" onClick={() => abort.current?.abort()}>Stop</button>}
          <button type="button" className={key ? '' : 'primary'} onClick={copy}>Copy as a prompt</button>
        </div>
      </form>
      {busy && <Note>Claude is reading your deck. This can take a minute.</Note>}
      {message && <Note>{message}</Note>}

      {!key ? (
        <form className="key" onSubmit={(e) => { e.preventDefault(); storeKey(draftKey.trim()); setDraftKey(''); }}>
          <p className="row-note">Copying the prompt works with any Claude account. To get answers here instead, add an API key from <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">the Claude Console</a>. Each review is billed to your key. The key stays in this browser and is sent only to Anthropic.</p>
          <label htmlFor="key">Anthropic API key</label>
          <div className="inline"><input id="key" type="password" autoComplete="off" value={draftKey} onChange={(e) => setDraftKey(e.target.value)} placeholder="sk-ant-…" /><button disabled={!draftKey.trim()}>Save key</button></div>
        </form>
      ) : <p className="row-note">Using the API key saved in this browser. <button className="quiet" onClick={() => storeKey('')}>Forget key</button></p>}

      {advice && (
        <div className="advice">
          <p>{advice.summary}</p>
          {advice.strengths.length > 0 && <><h2>Working well</h2><ul className="plain">{advice.strengths.map((s) => <li key={s}>{s}</li>)}</ul></>}
          {advice.weaknesses.length > 0 && <><h2>Needs work</h2><ul className="plain">{advice.weaknesses.map((s) => <li key={s}>{s}</li>)}</ul></>}
          <h2>Mana base</h2><p>{advice.manaBase}</p>
          {advice.adds.length > 0 && <><h2>Add</h2><ul>{advice.adds.map((p) => <CardRow key={p.card.id} card={p.card} deck={deck} actions={actions} note={p.reason} />)}</ul></>}
          {advice.cuts.length > 0 && <><h2>Cut</h2><ul>{advice.cuts.map((p) => <CardRow key={p.card.id} card={p.card} deck={deck} actions={actions} note={p.reason} cut />)}</ul></>}
          {advice.rejected.length > 0 && <p className="row-note">Left out because they aren't legal in this deck or don't exist: {advice.rejected.join(', ')}.</p>}
        </div>
      )}
    </>
  );
}
