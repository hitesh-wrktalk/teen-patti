import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, call, until } from './server-helpers.js';

test('reactions: a seated player sends one; everyone sees it on their seat', async () => {
  const { users } = await start();
  const [a, b, watcher] = await users('Ana', 'Ben', 'Wes');
  await call(a, 'sit', { seat: 4 });
  assert.equal((await call(a, 'react', { emoji: '🔥' })).ok, true);
  await until(() => watcher.events.some((e) => e.type === 'reaction'));
  for (const s of [a, b, watcher]) {
    await until(() => s.events.find((e) => e.type === 'reaction'));
    assert.deepEqual(s.events.find((e) => e.type === 'reaction'), { type: 'reaction', seat: 4, emoji: '🔥' });
  }
});

test('reactions: only the four emojis, only from a seat, at most one a second', async () => {
  const { users } = await start();
  const [a, watcher] = await users('Ana', 'Wes');
  assert.match((await call(watcher, 'react', { emoji: '👍' })).error, /seat/);
  await call(a, 'sit', { seat: 0 });
  assert.match((await call(a, 'react', { emoji: '<b>x</b>' })).error, /Unknown/);
  assert.match((await call(a, 'react', {})).error, /Unknown/);
  assert.equal((await call(a, 'react', { emoji: '😂' })).ok, true);
  assert.equal((await call(a, 'react', { emoji: '😂' })).skipped, true, 'second within a second is dropped');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(watcher.events.filter((e) => e.type === 'reaction').length, 1);
});
