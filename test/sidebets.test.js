import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildView } from '../server/game/view.js';
import { setup, sumDeltas } from './helpers.js';
import { start, call, until, seatAndDeal } from './server-helpers.js';

const bet = (table, who, seat, amount, balance = 100000) => table.placeSideBet(who, who.toUpperCase(), balance, seat, amount);

test('side-bets: pool split among bets on the winner', () => {
  const { table, act, ends, events } = setup(3, { hands: { 2: 'AS AH AD' } });
  bet(table, 'x', 2, 100);
  bet(table, 'y', 2, 300);
  bet(table, 'z', 1, 600);
  act(1, 'pack'); // seat 2's trail wins after seat 0 packs
  act(2, 'chaal');
  act(0, 'pack');
  const d = ends[0].sideDeltas;
  assert.deepEqual(d, { x: 150, y: 450, z: -600 }); // pool 1000: x 1/4, y 3/4
  assert.equal(sumDeltas(d), 0);
  assert.equal(sumDeltas(ends[0].deltas), 0, 'the hand itself still balances');
  assert.ok(!('x' in ends[0].deltas), 'a side-bet is not a hand played');
  const r = events.find((e) => e.type === 'sideBetResult');
  assert.equal(r.pool, 1000);
  assert.equal(r.refunded, false);
  assert.deepEqual(ends[0].summary.sideBets.bets.map((b) => b.payout), [250, 750, 0]);
});

test('side-bets: nobody backed the winner → every bet returned; odd chips go to winning bets', () => {
  const a = setup(3);
  bet(a.table, 'x', 1, 50);
  a.act(1, 'pack');
  a.act(2, 'pack'); // seat 0 wins; nobody backed seat 0
  assert.deepEqual(a.ends[0].sideDeltas, { x: 0 });
  assert.equal(a.ends[0].summary.sideBets.refunded, true);

  const b = setup(3);
  bet(b.table, 'x', 0, 10);
  bet(b.table, 'y', 0, 20);
  bet(b.table, 'z', 2, 11); // pool 41 over 30 backed: 13.66 + 27.33
  b.act(1, 'pack');
  b.act(2, 'pack');
  const d = b.ends[0].sideDeltas;
  assert.equal(sumDeltas(d), 0);
  assert.deepEqual(d, { x: 4, y: 7, z: -11 }); // 13+1 remainder, 27
});

test('side-bets: open in the first round only', () => {
  const a = setup(3);
  assert.equal(buildView(a.table, 'x').sideBets.open, true);
  a.act(1, 'chaal');
  a.act(2, 'chaal');
  bet(a.table, 'x', 0, 10); // seat 0 hasn't moved yet: still open
  a.act(0, 'chaal'); // everyone has moved
  assert.equal(a.table.hand.betsOpen, false);
  assert.throws(() => bet(a.table, 'y', 0, 10), /closed/);

  const b = setup(3);
  b.act(1, 'pack'); // a pack closes them straight away
  assert.throws(() => bet(b.table, 'y', 0, 10), /closed/);
  assert.equal(b.events.filter((e) => e.type === 'sideBetsClosed').length, 1);

  const c = setup(3);
  c.clock.advance(30000); // the first player times out: that's a pack too
  assert.equal(c.table.hand.betsOpen, false);
});

test('side-bets: who may bet, how much, and on whom', () => {
  const { table, act } = setup(3);
  assert.throws(() => bet(table, 'u1', 0, 10), /watching/, 'players at the table cannot');
  assert.throws(() => bet(table, 'x', 0, 9), /at least 10/);
  assert.throws(() => bet(table, 'x', 0, 10.5), /at least/);
  assert.throws(() => bet(table, 'x', 0, 500, 400), /Not enough/);
  assert.throws(() => bet(table, 'x', 7, 10), /not in the hand/);
  bet(table, 'x', 0, 10);
  assert.throws(() => bet(table, 'x', 2, 10), /already/);
  assert.throws(() => table.sit('x', 'X', 1000, 6), /side-bet/, "can't sit down with an open side-bet");
  const v = buildView(table, 'x');
  assert.deepEqual(v.me.sideBet, { seat: 0, amount: 10 });
  assert.deepEqual(v.sideBets.bets, [{ name: 'X', seat: 0, amount: 10 }]);
  assert.equal(buildView(table, 'u2').sideBets.pool, 10, 'the pool is public');
  act(1, 'pack');
  act(2, 'pack');
  assert.doesNotThrow(() => table.sit('x', 'X', 1000, 6), 'free to sit once the hand is over');
});

test('side-bets over sockets: a losing bet pays the winning bettor; DB and ledger agree', async () => {
  const { users, app } = await start();
  const s = await users('P0', 'P1', 'W1', 'W2');
  await seatAndDeal(s.slice(0, 2));
  const [w1, w2] = [s[2], s[3]];
  const first = s[0].latest.turnSeat;
  const other = 1 - first;
  await until(() => w1.latest?.sideBets?.open && w1.me && w2.me);
  assert.equal((await call(w1, 'sideBet', { seat: other, amount: 1000 })).ok, true);
  assert.equal((await call(w2, 'sideBet', { seat: first, amount: 500 })).ok, true);
  assert.equal((await call(s[first], 'act', { type: 'pack', seq: s[0].latest.seq })).ok, true); // `other` wins
  await until(() => app.db.getUser(w2.me.id).chips === 9500);
  assert.equal(app.db.getUser(w1.me.id).chips, 10500);
  const rows = app.db.raw.prepare("SELECT user_id, delta FROM ledger WHERE reason = 'sidebet' ORDER BY user_id").all();
  assert.deepEqual(rows.map((r) => r.delta).sort((a, b) => a - b), [-500, 500]);
  const played = app.db.getUser(w1.me.id).handsPlayed;
  assert.equal(played, 0, 'betting is not playing');
});
