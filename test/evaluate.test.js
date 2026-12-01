import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDeck, shuffle } from '../server/game/deck.js';
import { evaluate, compareHands } from '../server/game/evaluate.js';

// "AS KH QD" -> cards
const R = { A: 14, K: 13, Q: 12, J: 11, T: 10 };
const h = (str) => str.split(' ').map((c) => ({ r: R[c[0]] ?? Number(c[0]), s: c[1] }));

test('deck has 52 unique cards', () => {
  const d = createDeck();
  assert.equal(d.length, 52);
  assert.equal(new Set(d.map((c) => `${c.r}${c.s}`)).size, 52);
});

test('shuffle keeps the same cards and uses the injected randInt', () => {
  const d = createDeck();
  let calls = 0;
  const out = shuffle(d, (n) => { calls++; return 0; });
  assert.equal(out.length, 52);
  assert.equal(new Set(out.map((c) => `${c.r}${c.s}`)).size, 52);
  assert.equal(calls, 51);
});

test('category names', () => {
  assert.equal(evaluate(h('AS AH AD')).name, 'Trail');
  assert.equal(evaluate(h('5H 6H 7H')).name, 'Pure Sequence');
  assert.equal(evaluate(h('5H 6S 7H')).name, 'Sequence');
  assert.equal(evaluate(h('2H 9H KH')).name, 'Color');
  assert.equal(evaluate(h('9H 9S KH')).name, 'Pair');
  assert.equal(evaluate(h('2H 9S KH')).name, 'High Card');
});

test('category order trail > pure seq > seq > color > pair > high', () => {
  const order = ['2S 2H 2D', 'AH KH QH', 'AH KS QH', 'AH KH 9H', 'AH AS KD', 'AH KS 9D'];
  for (let i = 0; i < order.length - 1; i++) {
    assert.equal(compareHands(h(order[i]), h(order[i + 1])), 1, `${order[i]} > ${order[i + 1]}`);
  }
});

test('trails rank AAA > KKK > 222', () => {
  assert.equal(compareHands(h('AS AH AD'), h('KS KH KD')), 1);
  assert.equal(compareHands(h('2S 2H 2D'), h('KS KH KD')), -1);
});

test('sequences: AKQ > A23 > KQJ > 432', () => {
  assert.equal(compareHands(h('AS KH QD'), h('AS 2H 3D')), 1);
  assert.equal(compareHands(h('AS 2H 3D'), h('KS QH JD')), 1);
  assert.equal(compareHands(h('KS QH JD'), h('4S 3H 2D')), 1);
  assert.equal(evaluate(h('3S AH 2D')).name, 'Sequence');
  assert.equal(evaluate(h('KS AH 2D')).name, 'High Card'); // no wrap K-A-2
});

test('pair compares pair rank then kicker', () => {
  assert.equal(compareHands(h('KS KH 2D'), h('QS QH AD')), 1);
  assert.equal(compareHands(h('KS KH 9D'), h('KD KC 8D')), 1);
});

test('color and high card compare high to low', () => {
  assert.equal(compareHands(h('AH 9H 2H'), h('AS 8S 7S')), 1);
  assert.equal(compareHands(h('KH 9S 3D'), h('KS 9H 2C')), 1);
});

test('suits never break ties', () => {
  assert.equal(compareHands(h('AS KH 9D'), h('AH KD 9C')), 0);
  assert.equal(compareHands(h('5H 6H 7H'), h('5S 6S 7S')), 0);
});
