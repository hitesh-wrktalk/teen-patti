import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildView } from '../server/game/view.js';
import { setup } from './helpers.js';

test('own cards hidden until seen, then visible only to me', () => {
  const { table } = setup(3);
  let v = buildView(table, 'u1');
  assert.equal(v.me.seat, 1);
  assert.equal(v.me.cards, null);
  assert.equal(v.seats[1].cards, null);
  assert.equal(v.seats[1].cardCount, 3);
  table.act('u1', { type: 'see' });
  v = buildView(table, 'u1');
  assert.equal(v.me.cards.length, 3);
  assert.equal(v.seats[1].seen, true);
  for (const viewer of ['u0', 'u2', null]) {
    const o = buildView(table, viewer);
    assert.equal(o.seats[1].cards, null, `hidden from ${viewer}`);
    assert.equal(o.me.cards ?? null, null);
  }
});

test('actions and turn info are projected for the acting player', () => {
  const { table } = setup(3);
  const v = buildView(table, 'u1');
  assert.equal(v.turnSeat, 1);
  assert.equal(v.me.actions.chaal, 10);
  assert.equal(v.me.actions.raise, 20);
  assert.equal(v.seq, table.hand.seq);
  assert.ok(v.turnEndsIn > 0 && v.turnEndsIn <= 30000);
  assert.equal(buildView(table, 'u2').me.actions.chaal, null);
});

test('side-show reveal reaches only the two players', () => {
  const { table, act } = setup(3, { hands: { 1: 'AS AH AD', 2: 'KS QH 2D' } });
  table.act('u1', { type: 'see' });
  act(1, 'chaal');
  table.act('u2', { type: 'see' });
  act(2, 'sideshow');
  const prompt = buildView(table, 'u1').me.sideshowPrompt;
  assert.equal(prompt.fromSeat, 2);
  assert.equal(buildView(table, 'u0').me.sideshowPrompt, null);
  table.act('u1', { type: 'sideshowReply', accept: true });
  assert.equal(buildView(table, 'u1').seats[2].cards.length, 3);
  assert.equal(buildView(table, 'u2').seats[1].cards.length, 3);
  assert.equal(buildView(table, 'u0').seats[1].cards, null);
  assert.equal(buildView(table, 'u0').seats[2].cards, null);
  assert.equal(buildView(table, null).seats[2].cards, null);
});

test('show reveals both hands to everyone including spectators', () => {
  const { table, act } = setup(2);
  act(1, 'show');
  const v = buildView(table, null);
  assert.equal(v.phase, 'result');
  assert.equal(v.seats[0].cards.length, 3);
  assert.equal(v.seats[1].cards.length, 3);
  assert.equal(v.lastResult.winners.length, 1);
  assert.equal(v.me.seat, null);
});

test('spectator view has no actions and no seat', () => {
  const { table } = setup(2);
  const v = buildView(table, 'stranger');
  assert.equal(v.me.seat, null);
  assert.equal(v.me.actions.chaal, null);
  assert.equal(v.pot, 20);
});

test('someone sitting in a just-vacated seat during the result never sees the old hand', () => {
  const { table, act } = setup(2);
  table.act('u0', { type: 'see' });
  act(1, 'pack'); // u0 wins by fold, cards never shown
  assert.equal(table.phase, 'result');
  table.stand('u0');
  table.sit('u9', 'Newbie', 1000, 0);
  const v = buildView(table, 'u9');
  assert.equal(v.me.cards, null);
  assert.equal(v.seats[0].cards, null);
  assert.equal(v.seats[0].inHand, false);
  assert.equal(v.me.inHand, false);
});
