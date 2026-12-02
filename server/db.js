import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const DEFAULT_SETTINGS = { boot: 10, chaalLimitX: 128, potLimitX: 1024, turnSeconds: 30, startingChips: 10000 };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  username_lc TEXT NOT NULL UNIQUE,
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  chips INTEGER NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  hands_played INTEGER NOT NULL DEFAULT 0,
  hands_won INTEGER NOT NULL DEFAULT 0,
  biggest_pot INTEGER NOT NULL DEFAULT 0,
  last_seen INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  hand_id INTEGER,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS hands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ended_at INTEGER NOT NULL,
  pot INTEGER NOT NULL,
  winner_ids TEXT NOT NULL,
  summary_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

const toUser = (row) => row && {
  id: row.id,
  username: row.username,
  chips: row.chips,
  isAdmin: !!row.is_admin,
  handsPlayed: row.hands_played,
  handsWon: row.hands_won,
  biggestPot: row.biggest_pot,
  lastSeen: row.last_seen,
  pinHash: row.pin_hash,
  pinSalt: row.pin_salt,
};

export function openDb(path = 'data/teenpatti.db') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const sql = new DatabaseSync(path);
  sql.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  sql.exec(SCHEMA);
  const now = () => Date.now();
  const q = (s) => sql.prepare(s);

  const tx = (fn) => {
    sql.exec('BEGIN');
    try {
      const r = fn();
      sql.exec('COMMIT');
      return r;
    } catch (e) {
      sql.exec('ROLLBACK');
      throw e;
    }
  };

  const db = {
    raw: sql,
    countUsers: () => q('SELECT COUNT(*) AS n FROM users').get().n,
    createUser(username, pinHash, pinSalt, chips, isAdmin) {
      return tx(() => {
        const r = q(`INSERT INTO users (username, username_lc, pin_hash, pin_salt, chips, is_admin, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`).run(username, username.toLowerCase(), pinHash, pinSalt, chips, isAdmin ? 1 : 0, now());
        const id = Number(r.lastInsertRowid);
        q('INSERT INTO ledger (user_id, delta, reason, at) VALUES (?, ?, ?, ?)').run(id, chips, 'signup', now());
        return db.getUser(id);
      });
    },
    getUser: (id) => toUser(q('SELECT * FROM users WHERE id = ?').get(id)) ?? null,
    getUserByName: (name) => toUser(q('SELECT * FROM users WHERE username_lc = ?').get(String(name).toLowerCase())) ?? null,
    listUsers: () => q('SELECT * FROM users ORDER BY username_lc').all().map(toUser),
    touch: (id) => q('UPDATE users SET last_seen = ? WHERE id = ?').run(now(), id),
    addChips(userId, amount, reason, handId = null) {
      tx(() => {
        q('UPDATE users SET chips = chips + ? WHERE id = ?').run(amount, userId);
        q('INSERT INTO ledger (user_id, delta, reason, hand_id, at) VALUES (?, ?, ?, ?, ?)').run(userId, amount, reason, handId, now());
      });
      return db.getUser(userId);
    },
    /**
     * deltas: {userId: net}, stats: {userId: {won: bool}}; sideDeltas: spectators' side-bet results.
     * Each must sum to zero. Returns hand id.
     */
    applyHandResult({ pot, winnerIds, summary, deltas, stats, sideDeltas = {} }) {
      const sum = Object.values(deltas).reduce((a, b) => a + b, 0);
      if (sum !== 0) throw new Error(`hand deltas must sum to zero, got ${sum}`);
      const sideSum = Object.values(sideDeltas).reduce((a, b) => a + b, 0);
      if (sideSum !== 0) throw new Error(`side-bet deltas must sum to zero, got ${sideSum}`);
      return tx(() => {
        const r = q('INSERT INTO hands (ended_at, pot, winner_ids, summary_json) VALUES (?, ?, ?, ?)')
          .run(now(), pot, JSON.stringify(winnerIds), JSON.stringify(summary));
        const handId = Number(r.lastInsertRowid);
        for (const [uid, delta] of Object.entries(deltas)) {
          const won = stats[uid]?.won ? 1 : 0;
          q(`UPDATE users SET chips = chips + ?, hands_played = hands_played + 1, hands_won = hands_won + ?,
             biggest_pot = CASE WHEN ? = 1 AND ? > biggest_pot THEN ? ELSE biggest_pot END WHERE id = ?`)
            .run(delta, won, won, pot, pot, Number(uid));
          q('INSERT INTO ledger (user_id, delta, reason, hand_id, at) VALUES (?, ?, ?, ?, ?)').run(Number(uid), delta, 'hand', handId, now());
        }
        for (const [uid, delta] of Object.entries(sideDeltas)) {
          q('UPDATE users SET chips = chips + ? WHERE id = ?').run(delta, Number(uid));
          q('INSERT INTO ledger (user_id, delta, reason, hand_id, at) VALUES (?, ?, ?, ?, ?)').run(Number(uid), delta, 'sidebet', handId, now());
        }
        return handId;
      });
    },
    maxHandId: () => q('SELECT COALESCE(MAX(id), 0) AS m FROM hands').get().m,
    leaderboard: () => q(`SELECT id, username, chips, hands_won, hands_played, biggest_pot FROM users
      ORDER BY chips DESC, username_lc`).all().map((r) => ({
        id: r.id, username: r.username, chips: r.chips, handsWon: r.hands_won, handsPlayed: r.hands_played, biggestPot: r.biggest_pot,
      })),
    getSettings() {
      const out = { ...DEFAULT_SETTINGS };
      for (const { key, value } of q('SELECT key, value FROM settings').all()) {
        if (key in out) out[key] = Number(value);
      }
      return out;
    },
    setSettings(partial) {
      tx(() => {
        for (const [k, v] of Object.entries(partial)) {
          if (!(k in DEFAULT_SETTINGS)) continue;
          q('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v));
        }
      });
      return db.getSettings();
    },
    createSession(userId) {
      const token = randomBytes(24).toString('hex');
      q('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run(token, userId, now());
      return token;
    },
    getSessionUser(token) {
      if (typeof token !== 'string' || !token) return null;
      return toUser(q('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').get(token)) ?? null;
    },
    deleteSession: (token) => q('DELETE FROM sessions WHERE token = ?').run(token),
    setPin: (userId, hash, salt) => q('UPDATE users SET pin_hash = ?, pin_salt = ? WHERE id = ?').run(hash, salt, userId),
    deleteSessionsForUser: (userId) => q('DELETE FROM sessions WHERE user_id = ?').run(userId),
    setAdmin: (userId, value) => q('UPDATE users SET is_admin = ? WHERE id = ?').run(value ? 1 : 0, userId),
    countAdmins: () => q('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1').get().n,
    close: () => sql.close(),
  };
  return db;
}
