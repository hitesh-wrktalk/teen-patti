import { networkInterfaces } from 'node:os';
import { join, dirname } from 'node:path';
import { existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3000;
// On Railway, attach a Volume and the DB lives on it automatically (the container disk is wiped on every deploy).
const volume = process.env.RAILWAY_VOLUME_MOUNT_PATH;
const dbPath = process.env.DB_PATH || (volume ? join(volume, 'teenpatti.db') : 'data/teenpatti.db');
// One-time migration: if there is no database yet, start from the committed snapshot of the office DB.
const seed = 'seed/teenpatti.db';
if (!existsSync(dbPath) && existsSync(seed)) {
  mkdirSync(dirname(dbPath), { recursive: true });
  copyFileSync(seed, dbPath);
  console.log(`  Seeded ${dbPath} from ${seed}`);
}
const app = await createApp({ port, dbPath });
console.log(`  Database: ${dbPath}`);

const lan = Object.values(networkInterfaces()).flat()
  .filter((i) => i && i.family === 'IPv4' && !i.internal)
  .map((i) => `http://${i.address}:${app.port}`);

console.log('\n  ♠ ♥  TEEN PATTI is running  ♦ ♣\n');
console.log(`  On this machine:   http://localhost:${app.port}`);
for (const url of lan) console.log(`  On the office Wi-Fi: ${url}`);
if (app.db.countUsers() === 0) console.log('\n  The first account you create becomes the admin.');
console.log('\n  Press Ctrl+C to stop.\n');

const shutdown = async () => { await app.close(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
