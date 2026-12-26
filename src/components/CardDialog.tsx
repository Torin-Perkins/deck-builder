import { useState } from 'react';
import type { Actions } from '../App';
import { canBeCommander, canPair, copyLimit } from '../lib/analysis';
import { ROLE_INFO, detectRoles } from '../lib/roles';
import { isLand, ROLES, type Card, type Deck, type Role } from '../lib/types';
import { CardImage, Dialog } from './ui';

export function CardDialog({ card, deck, actions, close }: { card: Card; deck: Deck; actions: Actions; close: () => void }) {
  const [back, setBack] = useState(false);
  const entry = deck.entries.find((e) => e.card.id === card.id);
  const leading = deck.commanders.some((c) => c.id === card.id);
  const roles = entry?.roles ?? detectRoles(card);
  const qty = entry?.qty ?? 0;

  const toggle = (role: Role) => {
    const next = roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role];
    actions.update((d) => ({ ...d, entries: d.entries.map((e) => (e.card.id === card.id ? { ...e, roles: next } : e)) }));
  };
  const lead = (commanders: Card[]) => {
    actions.update((d) => ({ ...d, commanders, entries: d.entries.filter((e) => !commanders.some((c) => c.id === e.card.id)) }));
    close();
  };

  return (
    <Dialog label={card.name} close={close} className="card-dialog">
      <div>
        <CardImage card={back ? { ...card, image: card.backImage! } : card} lazy={false} />
        {card.backImage && <button onClick={() => setBack(!back)}>Show {back ? 'front' : 'back'}</button>}
      </div>
      <div className="card-facts">
        <h2>{card.name}</h2>
        <p className="row-note">
          {card.typeLine}
          {card.price !== undefined && <><br />About ${card.price.toFixed(2)}</>}
          {card.gameChanger && <><br />On the official Game Changers list</>}
        </p>
        {!leading && (
          <div className="stepper">
            <button onClick={() => actions.setQty(card, qty - 1)} disabled={!qty} aria-label="Remove one">−</button>
            <output>{qty} in deck</output>
            <button onClick={() => actions.setQty(card, qty + 1)} disabled={qty >= copyLimit(card)} aria-label="Add one">+</button>
          </div>
        )}
        {entry && !isLand(card) && (
          <fieldset className="roles">
            <legend>Roles in this deck</legend>
            {ROLES.map((r) => (
              <label key={r}><input type="checkbox" checked={roles.includes(r)} onChange={() => toggle(r)} />{ROLE_INFO[r].label}</label>
            ))}
          </fieldset>
        )}
        <div className="dialog-actions">
          {!leading && canBeCommander(card) && <button onClick={() => lead([card])}>Make this the commander</button>}
          {!leading && deck.commanders.length === 1 && canPair(deck.commanders[0], card) && <button onClick={() => lead([...deck.commanders, card])}>Add as second commander</button>}
          {leading && deck.commanders.length === 2 && <button onClick={() => lead(deck.commanders.filter((c) => c.id !== card.id))}>Remove from command zone</button>}
          <a href={card.url} target="_blank" rel="noreferrer">View on Scryfall</a>
        </div>
      </div>
    </Dialog>
  );
}
