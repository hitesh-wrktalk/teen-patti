# Teen Patti — hosted deploy (Vercel + Next.js, Supabase, Railway)

> **Status: on hold (2026-11-26).** The user decided to keep the game local-only for now. Nothing in this design has been built.

Date: 2026-11-26. Follows `2026-11-25-teen-patti-design.md` (the game itself is unchanged).

## Intent

Today the game runs on one laptop (`npm start` on port 4000) and is shared through an ngrok
tunnel whose URL changes on every restart. The user asked to move it to **Next.js on Vercel**
with **Supabase**, and chose to **keep the game server as-is and host it on Railway** (they
already have a Railway account).

Why (inferred — the user didn't say): a stable, always-on link that doesn't depend on the
laptop being awake. Players are 5–10 colleagues, mostly on phones in portrait.

## Goals

- Pages served by a Next.js app on Vercel at a stable URL.
- Game server (current Node + Socket.IO code) running always-on on Railway.
- Accounts, chips, leaderboard, hand history, ledger and settings stored in Supabase Postgres.
- Every existing account and chip balance in `data/teenpatti.db` carried over.
- The game plays exactly as it does now; all existing tests keep passing (adapted to Postgres).

## Non-goals

- No UI changes. The user explicitly said "keep it as it is". No React rewrite of the UI.
- No change to game rules, timers, or the engine in `server/game/`.
- No Supabase Auth, Supabase Realtime, or Supabase client in the browser.
- No multi-table or multi-instance scaling.
- No LAN/offline mode going forward (local dev still works, see below).

## Anti-goals (would make this a failure even if it "works")

- Anyone losing their chips or account in the move.
- PIN hashes or other user data readable through Supabase's public REST API.
- The game silently dropping hands because the server sleeps, restarts mid-hand routinely,
  or runs as more than one instance (the table lives in memory).
- Players having to sign up again or use email.

## Approaches considered

1. **Keep the game server, host it on Railway; Next.js on Vercel + Supabase Postgres for data.**
   Chosen by the user. Smallest change: engine and tests survive; Vercel does what it's good at
   (static pages); the long-lived Socket.IO process lives where long-lived processes can run.
2. Rewrite the game for serverless (state in Postgres, Supabase Realtime for pushes, RLS for
   hidden cards, deadline-based timeouts). Rejected: large rewrite of a working, tested engine,
   and timers/hidden-card privacy get much harder.
3. Host everything (pages + game) on Railway and skip Vercel. Not offered as the user asked for
   Next.js/Vercel; it remains a fallback if Vercel adds no value later.

Host for the game server: Railway (user's pick, ~US$5/month, always on). Fly.io and Render's free
tier (sleeps after 15 min idle) were the alternatives.

## Decided design

### Shape

```
phone/laptop ──https──▶ Vercel: Next.js (pages, CSS, client JS)
      │
      └──https + websocket──▶ Railway: game server (Socket.IO + /api/login|register|logout)
                                   │
                                   └──Postgres──▶ Supabase (users, ledger, hands, settings, sessions)
```

### Repo layout (monorepo, one repo)

- Root stays the **game server** (`server/`, `test/`, root `package.json`). Railway builds from
  the repo root and runs `npm start`.
- New `web/` folder is the **Next.js app** (own `package.json`). Vercel's Root Directory = `web`.
- `public/` (index.html markup, `css/`, `js/`) moves into the Next app. The game server stops
  serving static files.
- The project is not a git repo today. Railway and Vercel both deploy from GitHub, so it becomes
  a git repo pushed to a **private** GitHub repo under the user's account (the push is the user's
  call to approve). `data/` stays git-ignored.

### Next.js app (`web/`)

- App Router, plain JavaScript (matches the project; no TypeScript).
- One page renders today's `index.html` body markup as static JSX (ids/classes unchanged). The
  existing vanilla modules (`app.js`, `table-view.js`, `admin.js`, `cards.js`, `fx.js`,
  `sound.js`) are loaded unchanged-in-behaviour as a `type="module"` script from `web/public/js/`.
  React never re-renders the page, so the vanilla code owning the DOM is safe.
- The three CSS files load in the same order as today.
- `/admin` serves the same page (rewrite), because `app.js` opens the admin panel when
  `location.pathname === '/admin'`.
- `evaluate.js` is shared with the server today (served from `server/game/evaluate.js`). The
  Next build copies `../server/game/evaluate.js` into `web/public/js/evaluate.js` before building
  (the copy is git-ignored), so there is one source of truth.
- The game server URL comes from `NEXT_PUBLIC_GAME_SERVER_URL`, exposed to the vanilla code as a
  global (e.g. `window.TP_CONFIG.serverUrl`) set in the layout before `app.js` runs.
- Socket.IO client: loaded from the game server (`<serverUrl>/socket.io/socket.io.js`), as today.
- Viewport/theme-color meta and the ♠ favicon carry over.

### Client changes (minimal, `app.js` only)

- `fetch('/api/…')` → `fetch(serverUrl + '/api/…')`.
- `io({ auth })` → `io(serverUrl, { auth })`.
- Nothing else in the client changes.

### Game server changes

- **Database:** `server/db.js` moves from `node:sqlite` to Postgres (Supabase). Same functions,
  now `async`; callers in `app.js` and `auth.js` `await` them. Transactions stay transactions
  (`applyHandResult`, `addChips`, `createUser`). The zero-sum check on hand deltas stays.
- **Schema** (in `server/schema.sql`, applied idempotently at startup and by the migration script):
  same tables and columns as today (`users`, `sessions`, `ledger`, `hands`, `settings`). Ids are
  `bigint generated by default as identity`; timestamps stay epoch-ms `bigint` so no engine/view
  code changes. `username_lc` unique stays.
- **Lock down the public API:** Supabase exposes the `public` schema over REST. Every table gets
  `enable row level security` with **no policies**, so the anon/authenticated roles see nothing.
  The game server connects with the database's own credentials, which bypass RLS.
- **Connection:** `DATABASE_URL` env var = Supabase **session pooler** connection string (IPv4;
  Supabase's direct host is IPv6-only). SSL on. Small pool (≤5).
- **CORS:** `ALLOWED_ORIGINS` env var (comma-separated, e.g. the Vercel production URL and
  `http://localhost:3000`). Applied to Socket.IO's `cors` option and to the `/api/*` routes,
  including `OPTIONS` preflight (the client sends `content-type: application/json`).
- **No static serving:** remove `serveStatic`; `GET /` returns a tiny text/JSON "game server ok".
  Add `GET /healthz` → 200 for Railway's health check.
- **Login lockout** (my call): today it's keyed by `req.socket.remoteAddress`. Behind Railway's
  proxy that's the proxy's address, and in an office everyone shares one public IP anyway, so one
  person's typos would lock out everyone. Key the lockout by **lower-cased username** instead.
  Because the link is now public, the lockout **escalates**: 5 wrong PINs → 30 s; each further
  lockout of the same username doubles it (1 min, 2 min, …) up to **15 min**. A successful login
  resets that username's count. The message shows the actual wait ("Too many attempts — wait
  2 minutes"). Server-only; no UI change.
- **Sign-up stays open** (user's decision): anyone with the link can create an account, as today.
  The first account on an empty database still becomes admin — after migration the database is
  not empty, so this cannot be claimed by a stranger.
- **Port:** `PORT` from env (Railway sets it). Host `0.0.0.0`.
- `index.js` drops the LAN-address banner (prints the port only).
- **User cache (my call):** today `meFor()` reads the user row for every online player on every
  state broadcast, plus `sit`/`requireAdmin` reads. With a network database that puts round-trips
  in the hot path. The game server is the only writer, so it loads users into an in-memory map at
  startup and keeps it write-through (every db write updates the map). Reads in the hot path hit
  the map; session lookups on socket connect still query the db.
- Everything else in `app.js` (events, admin actions, broadcasting, `buildView`) is unchanged.
- **Regions (my call):** players are in India. Supabase project in **Mumbai (ap-south-1)**,
  Railway service in **Southeast Asia (Singapore)** — Railway's nearest region (~60 ms to Mumbai).

### Railway

- One service from the GitHub repo, root directory = repo root, start `npm start`.
- **Exactly one replica**, no autoscaling (the table is in memory).
- Health check path `/healthz`.
- Env: `DATABASE_URL`, `ALLOWED_ORIGINS`. Node ≥ 22 (from `engines`).
- Public domain: the Railway-generated `*.up.railway.app` domain (custom domain out of scope).
- A deploy restarts the server and ends any hand in progress (same as restarting the laptop
  today: chips already settled stay settled; the in-progress pot is lost, as now). Deploy
  between sessions.
- **Deploy trigger (my call):** Railway auto-deploys from `main` only. Work happens on branches;
  merging to `main` is the deploy, done when nobody is playing.

### Vercel

- Project from the same GitHub repo, Root Directory `web`, framework Next.js.
- Env: `NEXT_PUBLIC_GAME_SERVER_URL` = the Railway public URL.
- Production URL = the default `*.vercel.app` domain (custom domain out of scope).

### Supabase

- One project on the free plan. Free projects **pause after ~7 days with no database activity**;
  unpausing is one click in the dashboard. Accepted.
- Schema applied by the game server on boot (idempotent) — no Supabase CLI or migrations tool.

### Data migration (one-off)

- `scripts/migrate-sqlite.js <path-to-teenpatti.db>` with `DATABASE_URL` set: copies `users`
  (keeping ids, PIN hashes/salts, chips, stats, admin flags), `ledger`, `hands`, `settings` into
  Postgres in one transaction, then resets each identity sequence past the max id.
  Refuses to run if the target `users` table is not empty. **Does not copy sessions** — the
  site moves to a new origin, so browsers' stored tokens are gone anyway; everyone logs in once
  with their existing username + PIN.
- Run order on cut-over day: stop the laptop server → run migration → deploy → share the new link.
  Keep `data/teenpatti.db` as the backup.

### Local development

- **Local dev never points at the Supabase database** (a second server settling hands against
  real balances would break "nobody loses chips"). When `DATABASE_URL` is unset, the server uses
  PGlite stored in `data/pglite/` (git-ignored). PGlite is therefore a regular dependency, not a
  dev-only one. The local browser smoke test uses this too.
- Terminal 1: `ALLOWED_ORIGINS=http://localhost:3000 PORT=4000 npm start` (no `DATABASE_URL`).
- Terminal 2: `cd web && NEXT_PUBLIC_GAME_SERVER_URL=http://localhost:4000 npm run dev`.
- README rewritten for this setup plus a short deploy section.

### Tests

- Server tests run against **PGlite** (in-process Postgres, dev dependency) so `npm test` needs no
  Docker, network, or Supabase. `db.js` takes either a `DATABASE_URL` or an injected
  PGlite-backed client.
- All existing 55 tests keep their assertions except where the behaviour deliberately changes:
  - static-file / path-traversal test → replaced by `/healthz` and "no static files" tests;
  - lockout test → keyed by username (another username is not locked), escalates 30 s → 1 min
    → … capped at 15 min, resets on success.
- New tests: CORS allow/deny for `/api/*` and preflight; RLS enabled with no policies on every
  table; migration script copies a sample SQLite DB faithfully (ids, chips, PIN still verifies,
  sequences advanced so the next signup doesn't collide).
- Web app: a build check (`next build` succeeds) plus one browser smoke test against local
  servers: log in, sit, play a hand with bots, admin panel opens at `/admin`, at 390×844.

## Left to the builder

- Postgres driver (`pg` or `postgres`) and how the PGlite adapter is shaped.
- Next.js version (current stable), static export vs. default output.
- Exact JSX conversion of the markup, and how the config global is injected.
- How the evaluate.js copy runs (prebuild script vs. Next config).
- Commit granularity.

## Steps only the user can do

- Create the Supabase project and give the session-pooler `DATABASE_URL` (kept out of chat
  history where possible: put it in a local `.env`, git-ignored).
- Create/authorize the private GitHub repo push.
- Create the Railway service and the Vercel project (connect GitHub), set env vars.
- The builder can drive the CLIs (`npx @railway/cli`, `npx vercel`) once the user has logged in
  with `! railway login` / `! vercel login`.
