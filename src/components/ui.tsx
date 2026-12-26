import { useEffect, useRef, type ReactNode } from 'react';
import type { Actions } from '../App';
import { symbolUrl } from '../lib/scryfall';
import type { Card, Deck } from '../lib/types';

export const Symbol = ({ s }: { s: string }) => <img className="symbol" src={symbolUrl(s)} alt={`{${s}}`} />;
export const Cost = ({ cost }: { cost: string }) => (
  <span className="cost">{[...cost.matchAll(/\{([^}]+)\}/g)].map((m, i) => <Symbol key={i} s={m[1]} />)}</span>
);

export function CardImage({ card, lazy = true }: { card: Card; lazy?: boolean }) {
  return card.image
    ? <img className="card-img" src={card.image} alt={card.name} loading={lazy ? 'lazy' : undefined} width={488} height={680} />
    : <span className="card-img card-blank">{card.name}</span>;
}

export function Dialog({ label, close, children, className }: { label: string; close: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label={label} className={className} onClose={close} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div className="dialog-body">
        <button className="dialog-close quiet" onClick={() => ref.current?.close()}>Close</button>
        {children}
      </div>
    </dialog>
  );
}

/** A suggested or found card: art, what it is, why it's here, and a button that adds or removes it. */
export function CardRow({ card, deck, actions, note, cut }: { card: Card; deck: Deck; actions: Actions; note?: ReactNode; cut?: boolean }) {
  const qty = deck.entries.find((e) => e.card.id === card.id)?.qty ?? 0;
  const leading = deck.commanders.some((c) => c.id === card.id);
  return (
    <li className="card-row">
      <button className="row-main" onClick={() => actions.inspect(card)}>
        {card.art ? <img src={card.art} alt="" loading="lazy" /> : <span className="art-blank" />}
        <span>
          <span className="row-title"><strong>{card.name.split(' // ')[0]}</strong><Cost cost={card.manaCost} /></span>
          <span className="row-note">{note ?? card.typeLine}</span>
        </span>
      </button>
      {leading ? <span className="in-deck">Commander</span>
        : qty > 0 ? <button className="quiet" onClick={() => actions.setQty(card, cut ? qty - 1 : 0)} aria-label={`Remove ${card.name}`}>Remove</button>
        : <button onClick={() => actions.add(card)} aria-label={`Add ${card.name}`}>Add</button>}
    </li>
  );
}

export const percent = (n: number) => `${Math.round(n * 100)}%`;
export const Note = ({ children, tone }: { children: ReactNode; tone?: 'bad' }) => <p className="note" data-tone={tone} role={tone ? 'alert' : undefined}>{children}</p>;
