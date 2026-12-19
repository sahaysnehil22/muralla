import { after } from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { readConfig } from '../lib/config.mjs';
import { openCore } from '../lib/core.mjs';
import { parse } from '../lib/connectors.mjs';

export const PW = 'una-clave-larga-1', wait = (ms) => new Promise((r) => setTimeout(r, ms)), tmp = () => mkdtempSync(join(tmpdir(), 'mur-')), APP = join(import.meta.dirname, '..');
export const freePort = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const born = new Set(); process.on('exit', () => born.forEach((p) => p.kill('SIGKILL'))); after(() => born.forEach((p) => p.kill('SIGKILL')));
/* The real server as its own process */
export async function boot(env = {}, dir = tmp(), port = null) {
  port ||= await freePort(); const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.mjs'], { cwd: APP, env: { PATH: process.env.PATH, PORT: port, DATA_DIR: dir, ADMIN_EMAIL: 'a@b.pe', ADMIN_PASSWORD: PW, DRILL_STEP_MS: '150', DISK_MIN_MB: '0', ...env } });
  born.add(p); let out = '', gone = null; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); p.on('exit', (c) => (gone = c ?? 1));
  for (let i = 0; i < 100 && !out.includes('"listening"') && gone === null; i++) await wait(50);
  const c = { dir, port, p, base: `http://127.0.0.1:${port}`, jar: '', out: () => out, gone: () => gone };
  c.raw = (path, o = {}) => fetch(c.base + path, { redirect: 'manual', ...o });
  c.call = async (path, body, h = {}, method) => { const r = await c.raw('/api' + path, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { cookie: c.jar, 'x-muralla': '1', ...h }, body: body === undefined ? undefined : typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body) }); const k = r.headers.get('set-cookie'); if (k) c.jar = k.split(';')[0]; const t = await r.text(); let v; try { v = JSON.parse(t); } catch { v = t; } return { code: r.status, body: v, headers: r.headers }; };
  c.login = (o = {}) => c.call('/login', { email: 'a@b.pe', password: PW, ...o });
  c.source = async (kind = 'api', more = {}) => (await c.call('/sources', { name: more.name || kind + '-' + Math.random().toString(36).slice(2, 7), kind, ...more })).body;
  c.ingest = (token, rows, path = '/ingest') => c.call(path, rows, { authorization: 'Bearer ' + token, cookie: '' });
  c.state = async () => (await c.call('/state')).body;
  c.stop = (sig = 'SIGTERM') => new Promise((r) => { if (gone !== null) return r(gone); p.on('exit', r); p.kill(sig); });
  return c;
}
/* The product without HTTP, on a clock the test moves by hand. 09:00 in Lima on a Monday. */
export function core(env = {}, { start = Date.UTC(2026, 10, 2, 14), dir = tmp() } = {}) {
  const { cfg, bad } = readConfig({ DATA_DIR: dir, DISK_MIN_MB: '0', ...env }, APP); if (bad.length) throw new Error(bad.join()); const t = { now: start }, sent = []; let fail = () => null;
  const c = openCore(cfg, { now: () => t.now, send: async (who, m) => { const e = fail(who, m); if (e) throw new Error(e); sent.push({ to: who.name, channel: who.channel, at: t.now, ...m }); } });
  return Object.assign(c, { dir, t, sent, failWith: (f) => (fail = f), go: async (ms, step = 30000) => { const end = t.now + ms; while (t.now < end) { t.now = Math.min(end, t.now + step); await c.tick(); } },
    ev: (e) => c.store.tx(() => parse('api', [{ system: 'Core', time: new Date(t.now).toISOString(), ...e }], t.now).map((x) => c.engine.record({ ...x, source: 'prueba' }))[0]),
    incs: () => c.store.q('SELECT * FROM incidents ORDER BY id').all(), rules: (id = 1) => c.store.q('SELECT rule FROM signals WHERE incident=? ORDER BY id').all(id).map((r) => r.rule), actions: (a) => c.store.q('SELECT * FROM audit WHERE action=? ORDER BY seq').all(a), contact: (name, level = 1, min = 'low') => c.alerts.addContact('t', { name, channel: 'email', address: name.toLowerCase() + '@b.pe', level, min }) });
}
export const M = 60000, H = 36e5, D = 864e5;
