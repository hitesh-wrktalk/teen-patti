import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

const sessionOf = (events, userId) => events.find((e) => e.type === 'sessionEnd' && e.userId === userId);

test('session: leaving between hands reports chips, top-ups, net, hands and wins', () => {
  const { table, act, clock, events } = setup(3, { hands: { 2: 'AS AH AD' } });
  act(1, 'chaal'); // seat 1 pays 10 on top of the boot
  act(2, 'chaal');
  act(0, 'pack');
  act(1, 'pack'); // seat 2 wins the pot of 50
  clock.advance(6000); // result over
  table.addChips('u1', 500); // admin top-up: a rebuy, not winnings
  table.stand('u1'); // before the next hand is dealt
  assert.deepEqual(sessionOf(events, 'u1'), {
    type: 'sessionEnd', userId: 'u1', name: 'User1',
    startChips: 10000, topUps: 500, endChips: 10000 - 20 + 500, net: -20, hands: 1, wins: 0, minutes: 0,
  });
  table.stand('u2');
  const s2 = sessionOf(events, 'u2');
  assert.equal(s2.net, 30);
  assert.equal(s2.wins, 1);
});

test('session: leaving mid-hand reports once the hand is over, with that hand counted', () => {
  const { table, clock, events } = setup(3);
  table.stand('u1'); // seat 1's turn: packs and leaves
  assert.equal(sessionOf(events, 'u1'), undefined, 'not yet: the hand is still on');
  table.act('u2', { type: 'pack', seq: table.hand.seq });
  clock.advance(6000);
  const s = sessionOf(events, 'u1');
  assert.equal(s.hands, 1);
  assert.equal(s.net, -10);
  assert.equal(events.filter((e) => e.type === 'sessionEnd').length, 1);
});

test('session: sitting down again starts a fresh one', () => {
  const { table, act, clock, events } = setup(2);
  act(1, 'pack');
  clock.advance(6000);
  table.stand('u1');
  table.sit('u1', 'User1', 9990, 5);
  table.stand('u1');
  const ends = events.filter((e) => e.type === 'sessionEnd' && e.userId === 'u1');
  assert.equal(ends.length, 2);
  assert.deepEqual([ends[1].startChips, ends[1].hands, ends[1].net], [9990, 0, 0]);
});
