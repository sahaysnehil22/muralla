// Follows the install guide on a throwaway folder, with the settings used in production:
// separate folders, HTTPS behind a proxy, real mail protocol. Then attacks it, loses the server and restores it.
// node tools/smoke.mjs                      full run in temporary folders
// node tools/smoke.mjs --url https://...    read-only look at a server that is already running
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), wait = (ms) => new Promise((r) => setTimeout(r, ms)), kids = new Set(); let n = 0, box;
const must = (ok, what) => { if (!ok) throw new Error(what); console.log(`ok ${++n} ${what}`); };
const until = async (f, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await f(); if (v) return v; await wait(60); } return null; };
const port = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function outside(u) {
  const h = await fetch(`${u}/api/health`); must(h.ok, 'answers'); must((await fetch(`${u}/api/state`)).status === 401, 'nothing is shown without signing in');
  must((await fetch(`${u}/api/ingest`, { method: 'POST', body: '[]' })).status === 401, 'no events without a token'); must([401, 404].includes((await fetch(`${u}/api/metrics`)).status), 'metrics are private');
  const p = await fetch(u); must(/default-src 'none'|default-src 'self'/.test(p.headers.get('content-security-policy') || ''), 'content security policy present'); must(p.headers.get('x-content-type-options') === 'nosniff', 'type sniffing off');
  must((await (await fetch(`${u}/api/hello`)).json()).demo === false, 'demo mode is off');
}
try {
  const at = process.argv.indexOf('--url');
  if (at > 0) { const u = process.argv[at + 1].replace(/\/$/, ''); must(u.startsWith('https://'), 'the address uses HTTPS'); await outside(u); must((await fetch(u)).headers.has('strict-transport-security'), 'HTTPS is enforced for later visits'); const r = await fetch(`${u}/api/ready`); must(r.ok, 'ready: database, disk, backup and log are fine'); console.log('The server looks right from outside.'); process.exit(0); }
  box = mkdtempSync(join(tmpdir(), 'muralla-smoke-')); const dir = (x) => join(box, x);
  for (const f of ['server.mjs', 'cli.mjs', 'version.json', 'package.json', 'lib', 'public']) cpSync(join(root, 'app', f), dir(`app/${f}`), { recursive: true });
  for (const d of ['offsite', 'marks']) mkdirSync(dir(d));
  const mails = [], smtp = net.createServer((s) => { let data = false, buf = '', all = ''; s.on('error', () => {}); s.write('220 prueba\r\n'); s.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2); if (data) { if (l === '.') { data = false; mails.push(all); all = ''; s.write('250 ok\r\n'); } else all += `${l}\n`; } else if (/^DATA/i.test(l)) { data = true; s.write('354 go\r\n'); } else if (/^QUIT/i.test(l)) s.end('221 bye\r\n'); else s.write('250 ok\r\n'); } }); }); const mp = await port(); await new Promise((r) => smtp.listen(mp, '127.0.0.1', r)); smtp.unref();
  const P = await port(), pass = randomBytes(12).toString('hex'), u = `http://127.0.0.1:${P}`;
  const base = { PATH: process.env.PATH, NODE_NO_WARNINGS: '1', HOST: '127.0.0.1', PORT: P, HTTPS: '1', TRUST_PROXY: '1', ORG_NAME: 'Instalación de prueba', PUBLIC_URL: 'https://consola.example.test', DATA_DIR: dir('data'), SECRETS_DIR: dir('secrets'), AUDIT_DIR: dir('audit'), BACKUP_DIR: dir('backups'), BACKUP_OFFSITE_DIR: dir('offsite'), AUDIT_ANCHOR_DIR: dir('marks'), SMTP_HOST: '127.0.0.1', SMTP_PORT: mp, SMTP_TLS: 'none', SMTP_FROM: 'avisos@example.test' };
  const start = async (env) => { const p = spawn(process.execPath, ['server.mjs'], { cwd: dir('app'), env, stdio: ['ignore', 'pipe', 'pipe'] }); kids.add(p); let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); let gone = false; p.on('exit', () => { gone = true; kids.delete(p); }); const ok = await until(async () => gone || (await fetch(`${u}/api/health`).catch(() => null))?.ok); return { p, up: ok === true && !gone, out: () => out }; };
  const stop = (s) => new Promise((r) => { s.p.on('exit', r); s.p.kill('SIGTERM'); });
  const cli = (...a) => spawnSync(process.execPath, ['cli.mjs', ...a], { cwd: dir('app'), env: base, encoding: 'utf8' });
  const person = () => { let jar = ''; return async (path, body) => { const r = await fetch(`${u}/api${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { cookie: jar, 'x-muralla': '1', 'content-type': 'application/json', origin: u, 'x-forwarded-for': '10.0.0.9' }, body: body === undefined ? undefined : JSON.stringify(body) }); const k = r.headers.get('set-cookie'); if (k) jar = k.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { code: r.status, body: j, cookie: k }; }; };

  let s = await start({ ...base, DEMO: '1', ADMIN_PASSWORD: pass }); must(!s.up, 'demo mode refuses to start with production settings');
  s = await start({ ...base, ADMIN_EMAIL: 'jefa@example.test', ADMIN_PASSWORD: pass }); must(s.up, 'starts with four separate folders'); await outside(u);
  must(!s.out().includes(pass), 'the password is not in the log'); must((statSync(dir('secrets')).mode & 0o77) === 0 && readdirSync(dir('secrets')).every((f) => (statSync(dir(`secrets/${f}`)).mode & 0o77) === 0), 'secrets are readable only by the service');
  const admin = person(), l = await admin('/login', { email: 'jefa@example.test', password: pass }); must(l.code === 200 && /HttpOnly/.test(l.cookie) && /Secure/.test(l.cookie), 'first administrator signs in with a secure cookie');
  const c = (await admin('/contacts', { name: 'Guardia', channel: 'email', address: 'guardia@example.test', level: 1, min: 'low' })); must(c.code === 201, 'alert contact added'); const t = await admin(`/contacts/${c.body.id}/test`, {}); must(t.code === 200 && (await until(() => mails.length)), 'test alert arrives by mail');
  const src = await admin('/sources', { name: 'Wazuh', kind: 'wazuh' }), api = await admin('/sources', { name: 'Core', kind: 'api' }); must(src.code === 201 && api.code === 201, 'one token per connection');
  const before = mails.length, alert = dir('alerta.json'), send = (o) => { writeFileSync(alert, JSON.stringify({ timestamp: new Date().toISOString(), agent: { name: 'servidor-1' }, data: { srcip: '203.0.113.7', dstuser: 'proveedor' }, ...o })); return spawnSync(join(root, 'deploy/custom-muralla'), [alert, src.body.token, `${u}/api/ingest`], { encoding: 'utf8' }); };
  if (process.platform !== 'win32') { let bad = 0; for (let i = 0; i < 12; i++) bad += send({ id: `f${i}`, rule: { level: 5, groups: ['authentication_failed'], description: 'fallo' } }).status; bad += send({ id: 'ok', rule: { level: 3, groups: ['authentication_success'], description: 'ingreso' } }).status; must(bad === 0, 'the Wazuh script delivers its alerts'); must(spawnSync(join(root, 'deploy/custom-muralla'), [alert, 'token-falso', `${u}/api/ingest`]).status !== 0, 'the Wazuh script reports a wrong token'); }
  const ex = await fetch(`${u}/api/ingest`, { method: 'POST', headers: { authorization: `Bearer ${api.body.token}` }, body: JSON.stringify({ type: 'export', system: 'Core', account: 'proveedor', count: 4200 }) }); must(ex.status === 202, 'a business system sends a download');
  const inc = await until(async () => { const x = (await admin('/state')).body.incidents?.filter((i) => !i.drill); return x?.length ? x : null; }); must(inc, `the attack opens an incident (${inc?.map((i) => i.rule || i.title || i.id).join(', ')})`); must(await until(() => mails.length > before), 'and the alert leaves by mail');
  must(cli('anchor').status === 0 && existsSync(dir('marks/anchors.jsonl')), 'signed mark of the log kept outside'); 
  { const b = (await admin('/state')).body.blocks; must(b.mode === 'watch' && !b.list.some((x) => ['sending', 'active'].includes(x.state)), 'blocking starts in watch mode and nothing was blocked'); must((await admin('/blocks/mode', { mode: 'approve' })).body.error === 'no_enforcer', 'approval mode needs a connected firewall'); }
  const bk = cli('backup'); must(bk.status === 0 && /Restore test passed/.test(bk.stdout), 'backup written and opened again as a test'); must(readdirSync(dir('offsite')).some((f) => f.endsWith('.mbk')), 'a copy went to the outside folder'); must(cli('verify').status === 0, 'log whole');
  const file = dir(`offsite/${readdirSync(dir('offsite')).filter((f) => f.endsWith('.mbk')).at(-1)}`); must(!readFileSync(file).includes('jefa@example.test'), 'the copy is unreadable without its key');
  const rows = (await admin('/state')).body.incidents.length; await stop(s);

  renameSync(dir('data'), dir('lost-data')); renameSync(dir('audit'), dir('lost-audit')); renameSync(dir('backups'), dir('lost-backups')); renameSync(dir('secrets'), dir('saved-secrets'));
  must(cli('restore', file).status !== 0, 'without the keys the copy does not open'); renameSync(dir('saved-secrets'), dir('secrets')); if (existsSync(dir('data'))) rmSync(dir('data'), { recursive: true });
  const r = cli('restore', file); must(r.status === 0 && /Log: whole/.test(r.stdout), 'the server is lost and the outside copy brings it back');
  s = await start(base); must(s.up, 'starts again after the restore'); const again = person(); must((await again('/login', { email: 'jefa@example.test', password: pass })).code === 200, 'the same person signs in'); must((await again('/state')).body.incidents.length === rows, 'the incidents are still there'); must(cli('verify').status === 0, 'log and outside marks agree'); await stop(s);
  console.log(`\nAll ${n} checks passed. Not covered here: Docker, systemd, Caddy, a real certificate and real mail, WhatsApp or SMS providers.`);
} catch (e) { console.error(`FAILED ${e.message}`); process.exitCode = 1; } finally { kids.forEach((k) => k.kill('SIGKILL')); if (box) rmSync(box, { recursive: true, force: true }); }
process.exit();
