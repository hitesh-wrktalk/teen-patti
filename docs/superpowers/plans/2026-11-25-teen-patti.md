# Teen Patti Office LAN Game Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A LAN-hosted, multi-device-synced, graphical Teen Patti table for 5–10 colleagues with persistent play-chip balances, leaderboard and admin panel.

**Architecture:** One Node process: static HTTP + JSON auth endpoints + Socket.IO. A pure, clock-injected `Table` engine owns game state; `view.js` projects per-user state; the server pushes `state` (truth) and `event` (animation cue) messages to `user:<id>` rooms. SQLite (`node:sqlite`) stores users, sessions, ledger, hands, settings. Front-end is vanilla HTML/CSS/JS, no build.

**Tech Stack:** Node 26, `socket.io` (only dependency), `node:sqlite`, `node:test`, `socket.io-client` (devDependency, tests only).

**Spec:** `docs/superpowers/specs/2026-11-25-teen-patti-design.md`

## Global Constraints

- Only runtime dependency: `socket.io`. No CDN, no build step; everything served from `public/`.
- Port 3000 (override with `PORT`), bind `0.0.0.0`, print LAN URL(s) on start.
- Defaults: boot 10, chaal limit ×128, pot limit ×1024, turn 30 s, side-show reply 15 s, starting chips 10,000, between-hand countdown 5 s, max 10 seats.
- Username 2–16 chars `[A-Za-z0-9_ ]`, unique case-insensitive; PIN exactly 4 digits, scrypt+salt.
- Other players' cards never leave the server except: show/showdown → everyone; accepted side-show → the two players only.
- Sum of DB deltas per hand = 0.

## Review Focus

1. Two devices of one user tap Chaal simultaneously → exactly one bet is applied (stale `seq` rejected).
2. A player stands up / closes all tabs mid-hand while it's their turn → hand continues (auto-pack on timeout or immediate pack on stand), no stall.
3. Admin adds chips to a player mid-hand → balance increases, pot unaffected, end-of-hand delta still correct (no double count).
4. Server restart mid-hand → DB balances equal pre-hand balances (hand voided).
5. Spectator / non-involved player inspects socket traffic during a side-show → never receives the two hands.

Each is pinned by a test in Task 3, 4 or 5.

---

### Task 1: Scaffold, deck, hand evaluation

**Files:** Create `package.json`, `.gitignore`, `server/game/deck.js`, `server/game/evaluate.js`, `test/evaluate.test.js`

**Interfaces — Produces:**
- `Card = { r: 2..14, s: 'S'|'H'|'D'|'C' }`
- `createDeck(): Card[]`, `shuffle(cards, randInt = crypto.randomInt): Card[]` (Fisher–Yates, in place, returns same array)
- `evaluate(cards: Card[3]): { cat: 0..5, name: string, key: number[] }` — cat 5 Trail, 4 Pure Sequence, 3 Sequence, 2 Color, 1 Pair, 0 High Card
- `compareHands(a: Card[], b: Card[]): -1|0|1`

- [ ] Tests: AAA > KKK > … ; trail > pure seq > seq > color > pair > high; A-K-Q seq > A-2-3 seq > K-Q-J seq > 4-3-2; pair compares pair rank then kicker; color/high compare high→low; identical ranks different suits → 0; deck has 52 unique cards.
- [ ] Run `npm test` → FAIL; implement; run → PASS. Sequence key: AKQ→16, A23→15, else top card.

### Task 2: DB + auth

**Files:** Create `server/db.js`, `server/auth.js`, `test/auth.test.js`

**Interfaces — Produces:**
- `openDb(path = 'data/teenpatti.db'): Db` (`:memory:` allowed) with methods: `createUser(name, pinHash, salt, chips, isAdmin) → user`, `getUserByName(name)`, `getUser(id)`, `listUsers()`, `addChips(userId, amount, reason, handId=null)`, `applyHandResult({pot, winnerIds, summary, deltas:{userId:delta}, stats}) → handId` (one transaction), `leaderboard()`, `getSettings() → settings`, `setSettings(partial)`, `createSession(userId) → token`, `getSessionUser(token)`, `deleteSession(token)`, `setPin(userId, hash, salt)`, `setAdmin(userId, bool)`, `countUsers()`, `maxHandId()`
- `register(db, name, pin) → {token, user}` (first user is admin, gets `startingChips`, ledger reason `signup`); `login(db, name, pin) → {token, user}`; errors throw `Error` with user-facing message.

- [ ] Tests: register validates name/PIN; duplicate name (different case) rejected; first user admin, second not; login wrong PIN fails; session token resolves user; `applyHandResult` updates chips + ledger and deltas sum check throws if ≠ 0.

### Task 3: Table engine

**Files:** Create `server/game/table.js`, `test/table.test.js`

**Interfaces — Consumes:** Task 1. **Produces:** `class Table extends EventEmitter`:
- `new Table({ settings, clock = realClock, rng, handNumber = 0 })`; `clock = {now(), setTimeout(fn, ms), clearTimeout(id)}`
- `sit(userId, name, chips, seatIndex?) → seatIndex`, `stand(userId)`, `setSittingOut(userId, bool)`, `setConnected(userId, bool)`, `addChips(userId, amount)`, `updateSettings(settings)` (applies next hand)
- `act(userId, { type: 'see'|'pack'|'chaal'|'raise'|'sideshow'|'sideshowReply'|'show', seq?, accept? })` — throws on invalid; turn actions require `seq === hand.seq`
- emits `'event'` `{type, ...}` (handStart, deal, see, bet, pack, sideshowRequest, sideshowResult, show, win), `'change'`, `'handEnd'` `{deltas, pot, winnerIds, summary, stats}`
- Read-only fields used by view: `phase` ('waiting'|'countdown'|'playing'|'result'), `seats[10]`, `hand`, `settings`, `lastResult`, `countdownEndsAt`

- [ ] Tests (fake clock): hand needs 2 eligible; boot posted; blind chaal = stake, seen = 2×stake, raise doubles stake; raise disabled at cap; pot-limit forced showdown + split remainder; side-show accept/deny/timeout/tie-requester-packs; show tie requester loses; last remaining wins; timeout auto-packs and 2 consecutive → sitting out; stale seq rejected (Review 1); stand on own turn advances (Review 2); addChips mid-hand doesn't touch pot and delta sum = 0 (Review 3); can't-afford → only pack.

### Task 4: Per-user view

**Files:** Create `server/game/view.js`, `test/view.test.js`

**Produces:** `buildView(table, userId|null) → object` — seats (public info, `cards` only when allowed), pot, stake, phase, `turnSeat`, `turnEndsIn` ms, `seq`, `me: { seat, cards, seen, actions: {see, pack, chaal, raise, sideshow, show} (amount or null), sideshowPrompt }`, `lastResult`, `countdownEndsIn`.

- [ ] Tests: own unseen cards hidden; own seen cards shown; others' hidden; side-show reveal visible only to the two (Review 5); show reveals to spectator.

### Task 5: Server wiring, admin, leaderboard

**Files:** Create `server/index.js`, `server/app.js` (`createApp({dbPath, port}) → {server, io, db, table, close()}`), `test/server.test.js`

- HTTP: static `public/` (path traversal safe), `POST /api/register`, `POST /api/login`, `POST /api/logout`; per-IP login backoff.
- Socket: handshake `auth.token`; joins `user:<id>`; client→server `sit {seat}`, `stand`, `sitOut {value}`, `act {...}`, `admin:users`, `admin:addChips {userId, amount}`, `admin:resetPin {userId, pin}`, `admin:settings {...}`, `admin:setAdmin {userId, value}`; acks `{ok, error}`. Server→client `state`, `event`, `leaderboard`, `me`.
- `handEnd` → `db.applyHandResult`; restart → DB untouched mid-hand (Review 4).
- [ ] Tests: two sockets same user receive identical `state`; concurrent act with same seq → one applied (Review 1); non-admin admin calls rejected; addChips reflected in leaderboard; restart mid-hand keeps pre-hand balances (Review 4).

### Task 6: Front-end casino table

**Files:** Create `public/index.html`, `public/css/{ui,table,cards}.css`, `public/js/{app,table-view,cards,sound,fx,admin}.js`

- Login/register with PIN pad; table with felt/rail, 10 seats on ellipse (me at bottom), pot, stake, cards, action bar, timer ring, dealer button; deal/flip/chip/win/confetti animations; synthesized sounds + mute; leaderboard drawer; hand log; admin panel modal; phone portrait layout; `prefers-reduced-motion`.
- [ ] Manual verify in browser with 3 users (two devices for one), including phone-size viewport.

### Task 7: README + end-to-end verification

- [ ] README: install, `npm start`, find LAN IP, macOS firewall prompt, admin = first account.
- [ ] `npm test` all green; run server; play full hands in browser.
