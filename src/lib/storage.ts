import type { Card, Deck } from './types';

const KEY = 'deck-builder:decks';

export function newDeck(commanders: Card[], name = commanders.map((c) => c.name.split(' // ')[0]).join(' & ')): Deck {
  return { id: crypto.randomUUID(), name, commanders, entries: [], targets: {}, updated: Date.now() };
}

export function loadDecks(): Deck[] {
  try {
    const decks = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(decks) ? decks : [];
  } catch {
    return [];
  }
}

/** False when the browser refused the write (storage full or blocked). */
export function saveDecks(decks: Deck[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(decks));
    return true;
  } catch {
    return false;
  }
}
