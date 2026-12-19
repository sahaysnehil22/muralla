import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

/* The only file that knows about SQLite. Moving to Postgres means rewriting this one and checking the SQL used elsewhere. */
const V1 = `
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN('admin','analyst','auditor')), salt TEXT NOT NULL, hash TEXT NOT NULL, totp TEXT, totp_on INTEGER DEFAULT 0, totp_step INTEGER DEFAULT 0, fails INTEGER DEFAULT 0, locked INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS assets(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, en TEXT);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, asset INTEGER NOT NULL REFERENCES assets(id), source TEXT NOT NULL, type TEXT NOT NULL, level INTEGER NOT NULL, actor TEXT, ip TEXT, n INTEGER DEFAULT 0, text TEXT, ext TEXT UNIQUE, drill INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS ev_actor ON events(actor,type,ts);
CREATE INDEX IF NOT EXISTS ev_ts ON events(ts);
CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY, opened INTEGER NOT NULL, asset INTEGER NOT NULL REFERENCES assets(id), rule TEXT NOT NULL, actor TEXT, n INTEGER DEFAULT 0, contained INTEGER, how TEXT, closed INTEGER, closed_by TEXT, drill INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS incident_events(incident INTEGER NOT NULL REFERENCES incidents(id), event INTEGER NOT NULL, ts INTEGER, type TEXT, actor TEXT, ip TEXT, n INTEGER, text TEXT, PRIMARY KEY(incident,event));
CREATE TABLE IF NOT EXISTS tasks(incident INTEGER NOT NULL REFERENCES incidents(id), k TEXT NOT NULL, by TEXT, at INTEGER, PRIMARY KEY(incident,k));
CREATE TABLE IF NOT EXISTS weak(id INTEGER PRIMARY KEY, asset INTEGER NOT NULL REFERENCES assets(id), title TEXT NOT NULL, en TEXT, level TEXT NOT NULL CHECK(level IN('high','medium','low')), source TEXT NOT NULL, found INTEGER NOT NULL, fixed INTEGER, by TEXT, ext TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY, ts INTEGER NOT NULL, who TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL, prev TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);`;
const V2 = `
ALTER TABLE assets ADD COLUMN crit INTEGER DEFAULT 2;
ALTER TABLE assets ADD COLUMN personal INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN disabled INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN created INTEGER;
ALTER TABLE events ADD COLUMN country TEXT;
ALTER TABLE events ADD COLUMN asn TEXT;
ALTER TABLE events ADD COLUMN device TEXT;
ALTER TABLE events ADD COLUMN got INTEGER;
CREATE INDEX ev_asset ON events(asset,type,ts);
CREATE INDEX ev_ip ON events(ip,type,ts);
ALTER TABLE incidents ADD COLUMN severity TEXT DEFAULT 'high';
ALTER TABLE incidents ADD COLUMN first INTEGER;
ALTER TABLE incidents ADD COLUMN ack INTEGER;
ALTER TABLE incidents ADD COLUMN ack_by TEXT;
ALTER TABLE incidents ADD COLUMN benign INTEGER DEFAULT 0;
ALTER TABLE incidents ADD COLUMN hold INTEGER DEFAULT 0;
ALTER TABLE incidents ADD COLUMN esc INTEGER DEFAULT 0;
ALTER TABLE incidents ADD COLUMN esc_due INTEGER;
CREATE INDEX inc_open ON incidents(closed,drill);
CREATE TABLE signals(id INTEGER PRIMARY KEY, incident INTEGER NOT NULL REFERENCES incidents(id), ts INTEGER NOT NULL, rule TEXT NOT NULL, severity TEXT NOT NULL, why TEXT NOT NULL);
CREATE INDEX sig_inc ON signals(incident);
CREATE TABLE notes(id INTEGER PRIMARY KEY, incident INTEGER NOT NULL REFERENCES incidents(id), ts INTEGER NOT NULL, who TEXT NOT NULL, text TEXT NOT NULL);
CREATE TABLE accounts(actor TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'staff', protected INTEGER DEFAULT 0, first INTEGER, last INTEGER, oks INTEGER DEFAULT 0, lat REAL, lon REAL, geo_ts INTEGER);
CREATE TABLE places(actor TEXT NOT NULL, kind TEXT NOT NULL, v TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY(actor,kind,v));
CREATE TABLE sources(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, token TEXT NOT NULL, token2 TEXT, token2_until INTEGER, systems TEXT, created INTEGER NOT NULL, expires INTEGER NOT NULL, revoked INTEGER, quiet INTEGER NOT NULL, last INTEGER, silent INTEGER, events INTEGER DEFAULT 0, warned INTEGER DEFAULT 0);
CREATE TABLE gaps(source INTEGER NOT NULL REFERENCES sources(id), since INTEGER NOT NULL, until INTEGER);
CREATE TABLE contacts(id INTEGER PRIMARY KEY, name TEXT NOT NULL, channel TEXT NOT NULL CHECK(channel IN('email','webhook','whatsapp','sms')), address TEXT NOT NULL, secret TEXT, level INTEGER NOT NULL DEFAULT 1, min TEXT NOT NULL DEFAULT 'medium', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE outbox(id INTEGER PRIMARY KEY, k TEXT UNIQUE NOT NULL, incident INTEGER, kind TEXT NOT NULL, contact INTEGER NOT NULL, severity TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL, due INTEGER NOT NULL, tries INTEGER DEFAULT 0, state TEXT NOT NULL DEFAULT 'pending', sent INTEGER, error TEXT, held INTEGER DEFAULT 0);
CREATE INDEX out_due ON outbox(state,due);
CREATE TABLE invites(id TEXT PRIMARY KEY, kind TEXT NOT NULL, email TEXT NOT NULL, name TEXT, role TEXT, expires INTEGER NOT NULL, by TEXT NOT NULL);
CREATE TABLE recovery(user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, hash TEXT NOT NULL, PRIMARY KEY(user,hash));
CREATE TABLE login_fails(email TEXT NOT NULL, ip TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX lf ON login_fails(email,ts);
CREATE TABLE login_ips(user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, ip TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY(user,ip));`;
const V3 = `
CREATE TABLE blocks(id INTEGER PRIMARY KEY, ip TEXT NOT NULL, incident INTEGER NOT NULL REFERENCES incidents(id), rule TEXT NOT NULL, mode TEXT NOT NULL, state TEXT NOT NULL, minutes INTEGER NOT NULL, created INTEGER NOT NULL, warn TEXT, drill INTEGER DEFAULT 0, decided INTEGER, decided_by TEXT, note TEXT, applied INTEGER, until INTEGER, undone INTEGER, undone_by TEXT, leak INTEGER);
CREATE INDEX bl_inc ON blocks(incident);
CREATE INDEX bl_state ON blocks(state);
CREATE TABLE block_targets(block INTEGER NOT NULL REFERENCES blocks(id), name TEXT NOT NULL, state TEXT NOT NULL, ref TEXT, error TEXT, until INTEGER, PRIMARY KEY(block,name));
CREATE TABLE never_block(v TEXT PRIMARY KEY, note TEXT, by TEXT NOT NULL, ts INTEGER NOT NULL);`;
const STEPS = [V1, V2, V3];
export const SCHEMA = STEPS.length;

export function openStore(file, { now = Date.now, backupTo = null, readOnly = false } = {}) {
  const existed = existsSync(file); if (!readOnly) mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file, { readOnly });
  if (!readOnly) db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  let at = db.prepare('PRAGMA user_version').get().user_version, before = null;
  if (at > SCHEMA) { db.close(); throw new Error(`The data was written by a newer Muralla (schema ${at}, this version knows ${SCHEMA}). Install that version or restore an older backup.`); }
  const fresh = !existed || !db.prepare("SELECT 1 x FROM sqlite_master WHERE name='users'").get();
  if (at < SCHEMA && !readOnly) {
    if (!fresh && backupTo) { mkdirSync(backupTo, { recursive: true, mode: 0o700 }); before = join(backupTo, `before-schema-${SCHEMA}-${now()}.db`); db.prepare('VACUUM INTO ?').run(before); }
    for (; at < SCHEMA; at++) { db.exec('BEGIN IMMEDIATE'); try { db.exec(STEPS[at]); db.exec(`PRAGMA user_version=${at + 1}`); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); db.close(); throw e; } }
  }
  const cache = new Map(), q = (sql) => cache.get(sql) || (cache.set(sql, db.prepare(sql)), cache.get(sql));
  const s = { db, q, file, upgradedFrom: before, inTx: false, after: [],
    tx(fn) { if (s.inTx) return fn(); db.exec('BEGIN IMMEDIATE'); s.inTx = true; try { const r = fn(); db.exec('COMMIT'); s.inTx = false; const a = s.after; s.after = []; a.forEach((f) => f()); return r; } catch (e) { s.inTx = false; s.after = []; s.undone?.(); try { db.exec('ROLLBACK'); } catch { /* already rolled back, as on a full disk */ } throw e; } },
    later(fn) { if (s.inTx) s.after.push(fn); else fn(); },
    meta: (k, v) => (v === undefined ? q('SELECT v FROM meta WHERE k=?').get(k)?.v : q('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, String(v))),
    close: () => db.close() };
  return s;
}
