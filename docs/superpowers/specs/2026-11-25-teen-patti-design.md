# Teen Patti — Office LAN Game — Design

Date: 2026-11-25
Status: Draft for approval

## 1. Intent

A Teen Patti game that colleagues play together over the office Wi-Fi, for fun, with play chips.
One laptop runs a small server; everyone else opens a URL on their own laptop or phone.
It should look and feel like a proper casino table — felt, chips, dealing animations, effects —
not a plain form-based web page.

Who: 5–10 colleagues per session, each on their own laptop or phone.

## 2. Goals

- Real-time multiplayer Teen Patti at one table of up to 10 seats.
- Each person has an account. A person logged in on several devices sees the **same screen
  synced on all of them**, and may act from **any** of them.
- Chip balances persist across sessions (server restarts included).
- Leaderboard.
- Admin panel; the admin's main job is **adding chips** to players.
- Full, graphical casino-table view with effects (animations, sounds).
- Works in a modern browser on laptop and phone; no install for players.

## 3. Non-goals

- Real money, payments, cash-out — never.
- Internet hosting, multiple simultaneous tables, private rooms.
- Variants (Muflis, AK47, Joker, etc.) — classic rules only.
- Chat, voice, avatars uploaded by users.
- Native mobile apps.

## 4. Anti-goals (would be a failure even if it "works")

- A player can see another player's cards via the network/devtools before a show.
- Two devices of the same user drift out of sync or let the user act twice on one turn.
- Chips are created or destroyed by a bug (every chip movement must balance).
- The game stalls because someone walked away or their phone lost Wi-Fi.
- Needs internet access to run (office networks can be flaky / filtered).

## 5. Constraints

- Host machine: macOS, Node.js v26 (has built-in `node:sqlite`).
- Single dependency budget: `socket.io` only (server + its bundled client). No build step,
  no frontend framework, no CDN — all assets served locally.
- Players reach it at `http://<host-lan-ip>:3000`. The host laptop must stay on and on Wi-Fi.
- Project folder: `/Users/shubhamware/Documents/projects/teen-patti/`.

## 6. Approaches considered

1. **Node.js server + Socket.IO + plain HTML/CSS/JS + node:sqlite (CHOSEN).**
   Server is authoritative: deals, validates every action, holds the only true game state,
   pushes per-user views to every connected socket. Multi-device sync falls out naturally:
   all sockets of a user join the same per-user room and get the same view; an action from
   any of them is accepted once. One npm dependency, no build step.
2. **Python (FastAPI + websockets).** Equivalent capability; more setup on the host and no
   advantage here. Rejected.
3. **Serverless / one browser hosts via WebRTC.** Rejected: persistent balances, a
   leaderboard and cross-device sync all need a single durable authority; a browser tab
   can't reliably be that.

User picked approach 1.

## 7. Decided by the user

- Own laptops/phones; same account on multiple devices = same synced screen, either can play.
- 5–10 players typical.
- No real money. Leaderboard + persistent chip balances.
- Admin panel, used to add chips.
- Full table view, graphical, "like a proper casino table" with effects.
- Node.js approach.

## 8. Proposed by Claude (user may overrule)

- One table, max 10 seats. Extra people / late joiners spectate and are dealt in next hand.
- Login = username + 4-digit PIN. First account created becomes admin.
- Classic rules (section 9). Turn timer (default 30 s); timeout = pack.
- Starting chips for a new account: 10,000 (admin-configurable).
- Admin panel also holds table settings (boot, chaal limit, pot limit, turn timer,
  starting chips) and **reset a player's PIN** (forgotten PINs are otherwise a dead end).
- Everything (fonts, card faces, chip graphics, sounds) generated locally — CSS/SVG cards,
  Web Audio synthesized sounds — so it runs with no internet.

## 9. Game rules

### 9.1 Deck and hand ranking
52-card deck, 3 cards per player, shuffled server-side with `crypto.randomInt` Fisher–Yates.
Ranking, highest first:

1. **Trail** (three of a kind) — AAA highest, 222 lowest.
2. **Pure sequence** (straight flush).
3. **Sequence** (straight).
4. **Color** (flush).
5. **Pair**.
6. **High card**.

Sequences: A-K-Q is highest, **A-2-3 is second-highest**, then K-Q-J … down to 4-3-2.
Within a category compare by: trail rank; sequence position; for color/high card compare
highest card, then second, then third; for pair compare pair rank then kicker.
Suits never break ties.

### 9.2 Hand flow
1. Hand starts when ≥2 seated, non-sitting-out players each have ≥ boot chips.
   A short countdown (5 s) between hands.
2. Dealer button rotates clockwise. Each active player posts the **boot** into the pot.
3. Three cards dealt to each active player, face down. Everyone starts **blind**.
4. Action starts left of dealer and goes clockwise.

### 9.3 Stake and bets
- The **stake** (current blind bet) starts equal to the boot.
- On your turn:
  - **Blind** player: chaal = stake, or raise = 2× stake (stake doubles).
  - **Seen** player: chaal = 2× stake, or raise = 4× stake (stake doubles).
  - **See cards**: a blind player may look at any time (doesn't use the turn). Irreversible.
  - **Pack**: fold, forfeit everything already in the pot.
  - **Side-show** (seen only, ≥3 players still in): pay the seen chaal (2× stake), request
    comparison with the previous active player, who must also be seen. They accept or deny
    (15 s, timeout = deny; the acting turn timer pauses meanwhile). If accepted, **the two
    players see each other's cards** (sent only to those two user rooms); everyone else sees
    only who packed. Loser packs; **tie → requester packs**. If denied, turn passes on (chips
    already paid stay in pot). *(Claude's call: standard convention.)*
  - **Show** (exactly 2 players still in): either player may ask, whether blind or seen, by
    paying **their own chaal amount** (blind: stake; seen: 2× stake). Both hands are revealed
    **to the whole table, including spectators**; better hand wins the pot. **Tie → the player
    who asked for the show loses.** *(Claude's call: one symmetric rule, no blind/seen
    exceptions.)*
- **Chaal limit**: stake can't exceed boot × 128 (default); raise disabled at the cap.
- **Pot limit**: when the pot reaches boot × 1024 (default), the hand ends with a forced
  show among all remaining players; best hand wins; exact ties split the pot (remainder
  chip to the first tied player clockwise from dealer).
- Last player remaining after everyone else packs wins the pot without showing.

### 9.4 Insufficient chips
- A player must have ≥ boot to be dealt in; otherwise they auto sit-out until topped up.
- If on their turn a player can't afford the minimum chaal (which is also the cost of a
  show), their only option is pack. No all-in / side pots. The admin can top them up
  between hands. *(Claude's call: keeps chip accounting simple.)*

### 9.5 Away / disconnected
- Turn timer (default 30 s) shown as a ring around the acting seat. Timeout → auto-pack.
- A user counts as disconnected only when **all** their devices are disconnected. They keep
  their seat; their turns still time out. After missing 2 consecutive hands by timeout
  they're switched to **sit-out**; they rejoin with one tap.

## 10. Accounts, sessions, multi-device sync

- Register: username (unique, case-insensitive, 2–16 chars) + 4-digit PIN (hashed with
  `crypto.scrypt` + salt). Login returns a random session token stored in `localStorage`.
- A user may have any number of sessions/devices simultaneously.
- Server keeps `userId → Set<socket>`. On connect, socket authenticates with its token and
  joins room `user:<id>`. All UI state for that user (their cards if seen, pending side-show
  prompts, available actions, timer) is emitted to that room, so every device shows the
  same thing.
- Actions carry the table's current `actionSeq`; the server accepts an action only if the
  seq matches and it's that user's turn, then increments it. A second tap from another
  device is rejected as stale — no double-acting.
- Purely local UI state (sound mute, which panel is open) is per-device.

## 11. Persistence

SQLite file `data/teenpatti.db` via `node:sqlite`:

- `users(id, username, pin_hash, pin_salt, chips, is_admin, hands_played, hands_won,
  biggest_pot, created_at)`
- `sessions(token, user_id, created_at)`
- `ledger(id, user_id, delta, reason, hand_id, at)` — every chip movement
  (`hand`, `admin_add`, `signup`).
- `hands(id, started_at, ended_at, pot, winner_ids, summary_json)`
- `settings(key, value)`

Chip accounting: during a hand, bets are deducted from the in-memory balance only.
At hand end, one transaction writes each participant's net delta to `users.chips` +
`ledger`. If the server dies mid-hand, the DB still holds pre-hand balances, i.e. the hand
is effectively voided and refunded. Admin chip additions are written immediately to both
memory and DB.

Invariant (tested): sum of deltas for a hand = 0.

## 12. Screens

### 12.1 Login / register
Casino-style splash, username + PIN pad. "New player" toggle to register.

### 12.2 Table (main screen)
- Dark room background, oval green felt table with wooden/leather rail, gold trim,
  subtle vignette and table logo in the centre.
- 10 seat positions around the oval. **Your seat is always rendered at the bottom
  centre**; others rotate around accordingly.
- Each seat: avatar circle (initials + generated colour), name, chip balance, status tag
  (BLIND / SEEN / PACKED / SIDE-SHOW / AWAY), dealer button, current bet chip stack,
  circular countdown ring when acting, glow when acting.
- Centre: pot amount with a chip pile, current stake, hand number.
- Your cards large at the bottom; face down until you tap **See**.
- Action bar: See · Pack · Chaal (amount) · Raise (amount) · Side-show · Show —
  only valid actions enabled; amounts shown on buttons.
- Side panel / drawer: leaderboard, last-hand log ("Riya won 2,400 with Pure Sequence").
- Empty seats show "Sit here"; spectators see a "Take a seat" button.

```
        [Riya 4.2k]  [Amit 1.1k]  [Dev 8k]  [Neha 700]
   [Sana 3k]                                        [Om 2.5k]
                 ╭────────── POT 1,200 ──────────╮
                 │       Stake 40 · Hand #37      │
                 ╰───────────────────────────────╯
   [Raj 900]                                        [Kim 5k]
                       [You 6.1k ⏱]
                       🂠 🂠 🂠
     [ See ] [ Pack ] [ Chaal 40 ] [ Raise 80 ] [ Side-show ] [ Show ]
```

Phone (portrait): same table squeezed into a tall oval; seats shrink to avatar + chips;
action bar becomes a bottom sheet of large thumb buttons; leaderboard behind a tab.

### 12.3 Effects
- Cards fly from the dealer position to each seat, one at a time, round-robin.
- "See" flips your cards with a 3D flip.
- Bets: chips animate from seat to pot; pot counter ticks up.
- Win: winner's seat glows gold, pot chips slide to winner, cards of showdown players
  flip face-up, hand name banner ("PURE SEQUENCE!"). Trail / pure sequence wins get
  confetti/sparkle burst.
- Pack: cards slide in and fade, seat dims.
- Side-show: the two seats get a linked highlight; result banner to those two.
- Sounds (Web Audio synthesized): card deal swish, chip clink, flip, your-turn chime,
  timer-low tick, win fanfare. Mute toggle (per device).
- Respect `prefers-reduced-motion` by shortening animations.

### 12.4 Leaderboard
Ranked by current chip balance; columns: rank, player, chips, hands won, biggest pot.
Available in the table side panel and on its own page. Updates live.

### 12.5 Admin panel (`/admin`, admin accounts only)
- Player list: username, chips, online status, last seen.
- **Add chips**: amount input + button per player (positive integers only), recorded in
  the ledger with reason `admin_add`. Applies immediately, even mid-hand (to balance, not
  to the pot).
- Reset PIN for a player.
- Table settings: boot, chaal limit multiplier, pot limit multiplier, turn timer, starting
  chips. Changes apply from the next hand.
- Grant/revoke admin to another player.

## 13. Architecture

```
teen-patti/
  package.json            (dep: socket.io; scripts: start, test)
  server/
    index.js              HTTP static server + Socket.IO wiring, prints LAN URL on start
    db.js                 node:sqlite schema + queries
    auth.js               register/login/session, PIN hashing
    game/
      deck.js             deck, shuffle
      evaluate.js         hand ranking + comparison
      table.js            table state machine (seats, hand, betting, timers)
      view.js             per-user projection of table state (hides others' cards)
    admin.js              admin socket handlers
  public/
    index.html            single page: login, table, leaderboard, admin views
    css/                  table.css, cards.css, ui.css
    js/                   app.js (socket + routing), table-view.js (rendering/animation),
                          cards.js (SVG card faces), sound.js, admin.js
  test/                   node:test — evaluate, table engine, chip invariant, sync
  data/                   sqlite file (gitignored)
  README.md               how to run, find LAN IP, firewall note
```

- `table.js` is pure logic driven by `action(userId, type, payload)` and a clock
  abstraction, emitting events; no sockets inside — unit-testable.
- Server emits two kinds of messages to each user room: `state` (full per-user
  snapshot — used on connect and as the source of truth) and `event` (deal, bet, flip,
  win… — used to drive animations). Clients render from `state`; events only animate.
  A device that connects mid-hand just renders the snapshot.
- Never send other players' cards except: show / pot-limit showdown → the involved players'
  hands go to everyone; accepted side-show → each of the two gets the other's hand only.

## 14. Testing

- Unit: hand evaluation (every category, A-2-3 ordering, ties), betting amounts for
  blind/seen, chaal & pot limits, side-show / show tie rules, timeouts, chip invariant.
- Integration: two socket clients for one user receive identical states; a second action
  on the same turn is rejected; spectator never receives hidden cards.
- Manual: 3+ browsers (one phone) full hands on the LAN.

## 15. Left to the builder

- Default boot (suggest 10), what "biggest pot" counts (largest pot won), voluntary
  sit-out / leave seat, seat handling after a restart (everyone unseated), preventing
  revocation of the last admin.

- Exact visual styling, colours, animation timings, sound design.
- Exact layout coordinates for 10 seats and the phone layout.
- Socket message shapes, file splitting inside the outlined structure.
- Rate limiting on login attempts (simple per-IP backoff is fine).
