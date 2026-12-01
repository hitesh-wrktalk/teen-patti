import { randomInt } from 'node:crypto';

export const SUITS = ['S', 'H', 'D', 'C'];

export function createDeck() {
  const deck = [];
  for (const s of SUITS) for (let r = 2; r <= 14; r++) deck.push({ r, s });
  return deck;
}

/** Fisher–Yates in place. randInt(n) must return an integer in [0, n). */
export function shuffle(cards, randInt = randomInt) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}
