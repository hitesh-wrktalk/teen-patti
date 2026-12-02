# ♠ Teen Patti — office LAN table

A casino-style Teen Patti table for 5–10 colleagues on the office Wi-Fi.
Play chips only, no real money. One laptop runs the server; everyone else opens a link
on their laptop or phone.

## Run it

Needs Node.js 22.5 or newer (built-in SQLite).

```bash
cd teen-patti
npm install
npm start
```

The server prints the links, for example:

```
  On this machine:     http://localhost:3000
  On the office Wi-Fi: http://10.93.120.230:3000
```

Share the **office Wi-Fi** link with colleagues. On macOS, the first start may show a
"Do you want node to accept incoming connections?" prompt — click **Allow**, or others
can't connect. Keep the laptop awake and on the Wi-Fi while people play.

Use another port with `PORT=4000 npm start`. Data lives in `data/teenpatti.db`
(change with `DB_PATH=...`). Delete that file to reset every balance and account.

## Deploy on Railway

1. Railway → **New Project → Deploy from GitHub repo** → pick this repo. `railway.json` sets the build/start.
2. On the service, **add a Volume** (any mount path, e.g. `/data`). The DB goes there automatically
   via `RAILWAY_VOLUME_MOUNT_PATH`; without a volume every deploy wipes all accounts and chips.
3. **Settings → Networking → Generate Domain** to get a public URL.
4. Open it and **create your account right away** — the first account becomes the admin.

Keep it at **1 replica**: the table state lives in memory.

## Leaderboard

Ranked by chips. Each row also shows hands won, hands played, best pot won and the **win rate** (hands won ÷ hands played).

## Accounts

- Username + 4-digit PIN. **The first account created is the admin.**
- Log in on as many devices as you like — they all show the same table and you can act from any of them.

## Admin panel

Admins see a ⚙️ button (or open `/admin`):

- **Add chips** to any player (also works mid-hand — it tops up their balance, not the pot)
- Reset a forgotten PIN
- Make / remove admins
- Table settings: boot, chaal limit, pot limit, turn timer, starting chips (apply from the next hand)

## Rules used

- Boot goes into the pot; everyone starts **blind**. Tap your cards (or **See**) to look.
- Blind chaal = current stake; seen chaal = 2× stake. **Raise** doubles the stake.
- **Side-show** (seen players, 3+ left): compare privately with the previous player, who may accept or deny. Lower hand packs; a tie goes against whoever asked.
- **Friendly show** (free, packed players only): ask any player still in the hand to show you their cards. They get Accept / Deny (15 s, no answer = deny); the hand and their turn carry on meanwhile. Only you see the cards; the table only sees who asked whom and the answer. One ask per player per hand, one open ask at a time.
- **Show** when two remain: either player pays their chaal; hands revealed to all; a tie goes against whoever asked.
- Chaal limit (default 128× boot) stops raises; pot limit (default 1024× boot) forces a showdown among everyone left, ties split the pot.
- Hand ranking: Trail › Pure sequence › Sequence › Color › Pair › High card. A-K-Q is the top sequence, A-2-3 second.
- 30 s turn timer; running out packs you. Two timed-out hands in a row → sitting out (tap "I'm back").

## Develop

```bash
npm test
```

`server/game/` is the pure game engine (`table.js`), hand ranking (`evaluate.js`) and the
per-player view (`view.js`) that keeps other players' cards off the wire. `server/app.js`
wires HTTP + Socket.IO + SQLite. `public/` is the browser client (no build step).
Design and plan: `docs/superpowers/`.
