// Blocking an address. The stand-ins answer as the published sources of CrowdSec 1.8.2 and Wazuh 4.14.1 do.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP, D, H, M, boot, core, tmp, wait } from './kit.mjs';
import { readConfig } from '../lib/config.mjs';
import { openEnforcers } from '../lib/enforcers.mjs';
import { range } from '../lib/blocks.mjs';

const BAD = '45.10.20.30', open = []; after(() => open.forEach((s) => { s.closeAllConnections(); s.close(); }));
async function serve(fn, tls) { const log = [], s = (tls ? https : http).createServer(tls || {}, (q, r) => { let b = ''; q.on('data', (x) => (b += x)).on('end', () => { const u = new URL('http://x' + q.url); log.push({ m: q.method, p: u.pathname, u, b, h: q.headers }); const a = fn({ m: q.method, p: u.pathname, u, b, h: q.headers }); if (a === null) return; r.writeHead(a[0], { 'content-type': 'application/json' }); r.end(typeof a[1] === 'string' ? a[1] : JSON.stringify(a[1])); }); }); open.push(s); await new Promise((r) => s.listen(0, r)); return { log, port: s.address().port }; }
/* CrowdSec Local API: login, push an alert with its decision, read it back, delete by ip and scenario. */
async function lapi(o = {}) {
  const held = new Map(); let n = 0;
  const s = await serve(({ m, p, u, b, h }) => {
    if (p === '/v1/watchers/login') { const j = JSON.parse(b); return j.machine_id === 'muralla' && j.password === 'clave-de-prueba' ? [200, { code: 200, expire: 'x', token: 'jwt' }] : [403, { message: 'no' }]; }
    if (h.authorization !== 'Bearer jwt') return [401, { message: 'no' }];
    if (p === '/v1/alerts' && m === 'POST') {
      if (o.hang) return null; if (o.down) return [500, { message: 'x' }];
      const [a] = JSON.parse(b); for (const k of ['scenario', 'scenario_hash', 'scenario_version', 'message', 'events_count', 'start_at', 'stop_at', 'capacity', 'leakspeed', 'simulated', 'events', 'source']) if (!(k in a)) return [400, { message: 'missing ' + k }];
      for (const k of ['origin', 'type', 'scope', 'value', 'duration', 'scenario']) if (!a.decisions[0][k]) return [400, { message: 'missing decision ' + k }];
      if (o.allow?.includes(a.source.value)) return [201, []]; held.set(String(++n), a); return [201, [String(n)]];
    }
    const g = p.match(/^\/v1\/alerts\/(\d+)$/); if (g && m === 'GET') return [200, { id: Number(g[1]), decisions: o.forget ? [] : held.get(g[1]).decisions }];
    if (p === '/v1/decisions' && m === 'DELETE') { for (const k of u.searchParams.keys()) if (!['ip', 'scenario'].includes(k)) return [400, { message: 'filter' }]; if (o.noundo) return [403, { message: 'x' }]; let d = 0; for (const [k, a] of held) if (a.source.value === u.searchParams.get('ip') && a.scenario === u.searchParams.get('scenario')) { held.delete(k); d++; } return [200, { nbDeleted: String(d) }]; }
    return [404, {}];
  });
  return { ...s, held, o, env: { CROWDSEC_URL: `http://127.0.0.1:${s.port}`, CROWDSEC_MACHINE: 'muralla', CROWDSEC_PASSWORD: 'clave-de-prueba' } };
}
async function wazuh(o = {}, tls) {
  const s = await serve(({ m, p, u, b, h }) => {
    if (p === '/security/user/authenticate') return h.authorization === 'Basic ' + Buffer.from('muralla:clave').toString('base64') && u.searchParams.get('raw') === 'true' ? [200, 'a.b.c'] : [401, {}];
    if (p !== '/active-response' || m !== 'PUT' || h.authorization !== 'Bearer a.b.c') return [401, {}];
    const j = JSON.parse(b), ids = u.searchParams.get('agents_list').split(','); if (j.command !== 'firewall-drop3600') return [200, { data: { affected_items: [], failed_items: ids.map((i) => ({ error: { code: 1652 }, id: [i] })) }, error: 1 }];
    const bad = ids.filter((i) => o.off?.includes(i)); return [200, { data: { affected_items: ids.filter((i) => !bad.includes(i)), failed_items: bad.map((i) => ({ error: { code: 1707 }, id: [i] })) }, error: bad.length ? 2 : 0 }];
  }, tls);
  return { ...s, env: { WAZUH_API_URL: `${tls ? 'https://localhost' : 'http://127.0.0.1'}:${s.port}`, WAZUH_API_USER: 'muralla', WAZUH_API_PASSWORD: 'clave', WAZUH_AGENTS: '001,004' } };
}
const attack = (c, ip = BAD, account = 'ana', more = {}) => { for (let i = 0; i < 10; i++) c.ev({ type: 'login_failed', account, ip, ...more }); c.ev({ type: 'login_ok', account, ip, ...more }); };
const rows = (c) => c.store.q('SELECT * FROM blocks ORDER BY id').all(), B = (c, id = 1) => c.blocks.view(c.store.q('SELECT * FROM blocks WHERE id=?').get(id));
const ready = async (env = {}) => { const s = await lapi(env), c = core(s.env); await c.blocks.setMode('approve', 't'); return { s, c }; };

test('watching is the default: it writes down what it would have done and calls nobody', async () => {
  const s = await lapi(), c = core(s.env); await c.contact('Ana'); attack(c); assert.equal(c.blocks.mode(), 'watch'); const [b] = rows(c); assert.equal(b.state, 'would'); assert.equal(b.ip, BAD); assert.equal(b.rule, 'takeover'); await c.go(3 * M); assert.equal(s.log.length, 0);
  assert.doesNotMatch(c.sent[0].body, /bloqueo/); await assert.rejects(c.blocks.approve(1, 't'), /block_mode/); assert.deepEqual([c.blocks.stats(0).candidates, c.blocks.stats(0).wrong], [1, 0]); c.engine.close(c.incs()[0], 't', { benign: true, note: 'x' }); assert.equal(c.blocks.stats(0).wrong, 1);
});
test('there is no automatic mode, and approval needs a working connection', async () => {
  const c = core(); await assert.rejects(c.blocks.setMode('auto', 't'), /bad_policy/); await assert.rejects(c.blocks.setMode('approve', 't'), /no_enforcer/);
  const s = await lapi(), w = core({ ...s.env, CROWDSEC_PASSWORD: 'otra' }); await assert.rejects(w.blocks.setMode('approve', 't'), /enforcer_down/); assert.equal(w.blocks.mode(), 'watch'); assert.deepEqual(await w.blocks.check('t'), [{ name: 'crowdsec', ok: false, error: 'refused_login' }]);
});
test('a person approves: CrowdSec gets the order, confirms it, and it ends on time by itself', async () => {
  const { s, c } = await ready(); await c.contact('Ana'); attack(c); await c.go(M); assert.match(c.sent[0].body, /bloqueo propuesto para 45\.10\.20\.30\. No se aplica hasta que una persona/); assert.ok(!s.log.some((l) => l.p === '/v1/alerts'), 'nothing is sent before approval');
  const r = await c.blocks.approve(1, 'ana@b.pe', { minutes: 60 }); assert.equal(r.state, 'active'); assert.equal(r.targets[0].state, 'ok'); const d = [...s.held.values()][0].decisions[0]; assert.deepEqual([d.value, d.type, d.duration, d.origin], [BAD, 'ban', '3600s', 'cscli']);
  assert.equal(c.actions('block_approved')[0].who, 'ana@b.pe'); await assert.rejects(c.blocks.approve(1, 't'), /block_done/); await c.go(59 * M); assert.equal(B(c).state, 'active'); await c.go(2 * M); assert.equal(B(c).state, 'expired'); assert.ok(c.audit.verify().ok);
});
test('undo removes only what Muralla asked for', async () => { const { s, c } = await ready(); s.held.set('99', { scenario: 'crowdsecurity/ssh-bf', source: { value: BAD }, decisions: [] }); attack(c); await c.blocks.approve(1, 't'); const r = await c.blocks.lift(1, 't'); assert.equal(r.left, 0); assert.equal(B(c).state, 'undone'); assert.deepEqual([...s.held.keys()], ['99']); });
test('an undo that fails is not shown as done', async () => { const { s, c } = await ready({ noundo: true }); attack(c); await c.blocks.approve(1, 't'); assert.equal((await c.blocks.lift(1, 't')).left, 1); assert.equal(B(c).state, 'active'); assert.equal(B(c).targets[0].state, 'stuck'); s.o.noundo = false; assert.equal((await c.blocks.lift(1, 't')).left, 0); assert.equal(B(c).state, 'undone'); });
test('failures are told as failures: server error, allow list, order not kept', async () => {
  for (const [o, err, st] of [[{ down: true }, 'status_500', 'failed'], [{ allow: [BAD] }, 'allowlisted', 'failed'], [{ forget: true }, 'not_held', 'unsure']]) { const { c } = await ready(o); await c.contact('Ana'); attack(c); const r = await c.blocks.approve(1, 't'); assert.equal(r.state, 'failed'); assert.equal(r.targets[0].error, err); assert.equal(r.targets[0].state, st); await c.go(M); assert.ok(c.sent.some((m) => /No se pudo bloquear/.test(m.subject))); }
});
test('never blocked: internal addresses, the list, and whoever is using Muralla', async () => {
  const { c } = await ready(); c.blocks.addNever('200.48.0.0/16', 'sede', 't'); c.blocks.addNever('2800:200::/32', 'sede', 't'); await c.users.create('jefa@b.pe', 'Jefa', 'admin', 'una-clave-larga-1'); c.store.q('INSERT INTO login_ips VALUES(1,?,?)').run('190.1.1.1', c.t.now);
  for (const [i, [ip, why]] of [['10.0.0.8', 'block_inside'], ['192.168.1.4', 'block_inside'], ['127.0.0.1', 'block_inside'], ['200.48.7.7', 'block_never'], ['2800:200:1::5', 'block_never'], ['190.1.1.1', 'block_team']].entries()) { attack(c, ip, 'u' + i, { system: 'S' + i }); const b = rows(c).at(-1); assert.deepEqual([b.ip, b.state, b.warn], [ip, 'spared', why]); await assert.rejects(c.blocks.approve(b.id, 't', { force: true }), /block_done/); }
});
test('the list is checked again at the moment of approving', async () => { const { s, c } = await ready(); attack(c); c.blocks.addNever(BAD, 'proveedor', 't'); await assert.rejects(c.blocks.approve(1, 't', { force: true }), /block_never/); assert.equal(s.held.size, 0); });
test('a shared office, a protected account or a known address asks twice', async () => {
  const { c } = await ready(); for (const a of ['x1', 'x2', 'x3']) c.ev({ type: 'login_ok', account: a, ip: BAD }); attack(c); assert.equal(rows(c)[0].warn, 'block_shared'); await assert.rejects(c.blocks.approve(1, 't'), /block_shared/); assert.equal((await c.blocks.approve(1, 't', { force: true })).state, 'active'); assert.match(c.actions('block_approved')[0].detail, /pese a block_shared/);
  const k = (await ready()).c; k.ev({ type: 'login_ok', account: 'ana', ip: BAD }); k.t.now += 3 * D; attack(k); assert.equal(rows(k)[0].warn, 'block_known');
});
test('the address that guessed is blamed, not the owner who finally signed in', async () => {
  const { c } = await ready(); for (let i = 0; i < 12; i++) c.ev({ type: 'login_failed', account: 'ana', ip: BAD }); c.ev({ type: 'login_ok', account: 'ana', ip: '181.5.5.5' }); assert.deepEqual(rows(c).map((b) => b.ip), [BAD]);
  const d = (await ready()).c; for (let i = 0; i < 12; i++) d.ev({ type: 'login_failed', account: 'ana', ip: `45.1.1.${i + 1}` }); d.ev({ type: 'login_ok', account: 'ana', ip: '181.5.5.5' }); assert.equal(d.incs().length, 1); assert.equal(rows(d).length, 0, 'guesses spread over many addresses prove nothing about one');
});
test('downloads and odd places never propose a block', async () => { const { c } = await ready(); c.ev({ type: 'export', account: 'a', count: 9000, ip: BAD }); c.ev({ type: 'admin_created', account: 'b', ip: BAD, system: 'Z' }); assert.ok(c.incs().length >= 1); assert.equal(rows(c).length, 0); });
test('hourly limit', async () => { const { s, c } = await ready(); c.policy.update('t', { blockCap: 2 }); for (let i = 0; i < 3; i++) attack(c, `45.2.2.${i + 1}`, 'u' + i, { system: 'S' + i }); await c.blocks.approve(1, 't'); await c.blocks.approve(2, 't'); await assert.rejects(c.blocks.approve(3, 't'), /block_cap/); assert.equal(s.held.size, 2); c.t.now += H + 1; assert.equal((await c.blocks.approve(3, 't')).state, 'active'); });
test('two people press at once: one order', async () => { const { s, c } = await ready(); attack(c); const r = await Promise.allSettled([c.blocks.approve(1, 'a'), c.blocks.approve(1, 'b')]); assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1); assert.equal(s.held.size, 1); });
test('emergency stop: everything ends, proposals fall, back to watching', async () => { const { s, c } = await ready(); for (let i = 0; i < 3; i++) attack(c, `45.2.2.${i + 1}`, 'u' + i, { system: 'S' + i }); await c.blocks.approve(1, 't'); await c.blocks.approve(2, 't'); assert.deepEqual(await c.blocks.stop('t'), { lifted: 2, left: 0 }); assert.equal(s.held.size, 0); assert.equal(c.blocks.mode(), 'watch'); assert.deepEqual(rows(c).map((b) => b.state), ['undone', 'undone', 'lapsed']); });
test('emergency stop while an order is travelling: it is taken back', async () => { const { s, c } = await ready(); attack(c); const p = c.blocks.approve(1, 't'); await c.blocks.stop('t'); await p; assert.equal(s.held.size, 0); assert.equal(B(c).state, 'undone'); });
test('an old proposal expires, a refusal needs a reason', async () => { const { c } = await ready(); attack(c); assert.throws(() => c.blocks.refuse(1, 't', ''), /note_needed/); attack(c, '45.3.3.3', 'beto', { system: 'Z' }); c.blocks.refuse(2, 't', 'es un proveedor'); await c.go(25 * H, H); assert.deepEqual(rows(c).map((b) => b.state), ['lapsed', 'refused']); });
test('if the address keeps arriving, Muralla says the block does not work', async () => { const { c } = await ready(); await c.contact('Ana'); attack(c); await c.blocks.approve(1, 't'); await c.go(M); c.ev({ type: 'login_failed', account: 'ana', ip: BAD }); await c.go(M); assert.equal(B(c).leak, null, 'a short delay is normal'); await c.go(5 * M); c.ev({ type: 'login_failed', account: 'ana', ip: BAD }); await c.go(M); assert.ok(B(c).leak); assert.equal(c.sent.filter((m) => /sigue llegando/.test(m.subject)).length, 1); });
test('a restart in the middle of an order is reported as unknown', async () => { const s = await lapi(), c = core(s.env); await c.blocks.setMode('approve', 't'); attack(c); c.store.q("UPDATE blocks SET state='sending'").run(); c.store.q("INSERT INTO block_targets(block,name,state) VALUES(1,'crowdsec','sending')").run(); c.close(); const d = core(s.env, { dir: c.dir, start: c.t.now }); assert.equal(B(d).state, 'failed'); assert.equal(B(d).targets[0].state, 'unsure'); assert.equal((await d.blocks.lift(1, 't')).left, 0); });
test('Wazuh: right command, only the listed computers, partial answers shown, no false undo', async () => {
  const w = await wazuh({ off: ['004'] }), c = core(w.env); await c.blocks.setMode('approve', 't'); attack(c); const r = await c.blocks.approve(1, 't', { minutes: 15 }), put = w.log.find((l) => l.m === 'PUT'); assert.equal(put.u.searchParams.get('agents_list'), '001,004'); assert.deepEqual(JSON.parse(put.b), { command: 'firewall-drop3600', arguments: [], alert: { data: { srcip: BAD } } });
  assert.equal(r.targets[0].error, '1/2'); assert.equal(r.until, c.t.now + H, 'shows the time Wazuh will really take'); assert.equal((await c.blocks.lift(1, 't')).left, 1); assert.equal(B(c).targets[0].error, 'ends_alone'); await c.go(61 * M); assert.equal(B(c).state, 'undone');
  const x = core({ ...w.env, WAZUH_BLOCK_SECONDS: '600' }); await x.blocks.setMode('approve', 't'); attack(x); assert.equal((await x.blocks.approve(1, 't')).targets[0].error, 'wazuh_1652');
});
test('both connected and one fails: in place, and the gap is told', async () => { const s = await lapi({ down: true }), w = await wazuh(), c = core({ ...s.env, ...w.env }); await c.contact('Ana'); await c.blocks.setMode('approve', 't'); attack(c); const r = await c.blocks.approve(1, 't'); assert.equal(r.state, 'active'); assert.deepEqual(r.targets.map((t) => t.state), ['failed', 'ok']); await c.go(M); assert.ok(c.sent.some((m) => /a medias/.test(m.subject))); });
test('certificates are always checked', async () => {
  const d = tmp(); execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(d, 'k.pem'), '-out', join(d, 'c.pem'), '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore' }); const tls = { key: readFileSync(join(d, 'k.pem')), cert: readFileSync(join(d, 'c.pem')) }, w = await wazuh({}, tls);
  const go = (more) => openEnforcers(readConfig({ DATA_DIR: d, ...w.env, ...more }, APP).cfg)[0].check(); await assert.rejects(go({}), /SELF_SIGNED|CERT/); await go({ WAZUH_API_CA: join(d, 'c.pem') });
});
test('settings that would be dangerous are refused', () => {
  const bad = (e) => readConfig({ DATA_DIR: tmp(), ...e }, APP).bad.join(), cs = { CROWDSEC_MACHINE: 'm', CROWDSEC_PASSWORD: 'p' }, wz = { WAZUH_API_URL: 'https://w.local:55000', WAZUH_API_USER: 'u', WAZUH_API_PASSWORD: 'p' };
  assert.match(bad({ ...cs, CROWDSEC_URL: 'http://10.0.0.4:8080' }), /must use https/); assert.equal(bad({ ...cs, CROWDSEC_URL: 'http://127.0.0.1:8090' }), ''); assert.match(bad({ CROWDSEC_URL: 'https://x.pe' }), /also set CROWDSEC_MACHINE, CROWDSEC_PASSWORD/); for (const a of ['all', '000', '001,all', '1;rm']) assert.match(bad({ ...wz, WAZUH_AGENTS: a }), /WAZUH_AGENTS/); assert.match(bad({ ...cs, CROWDSEC_URL: 'https://x.pe', DEMO: '1' }), /DEMO=1/);
  for (const r of ['0.0.0.0/0', '10.0.0.0/7', 'x', '1.2.3.4/33', '::/16', '1.2.3.4/8/8', 'fe80::1%eth0']) assert.equal(range(r), null, r); assert.equal(range('200.48.0.0/16').v, '200.48.0.0/16');
});
test('through the server: who may do what, and a drill blocks nothing real', async () => {
  const s = await lapi(), C = await boot(s.env); await C.login(); const inv = (await C.call('/users', { name: 'Aud', email: 'aud@b.pe', role: 'auditor' })).body; await C.call('/accept', { token: inv.token, password: 'otra-clave-larga-2' }); assert.equal((await C.call('/blocks/mode', { mode: 'approve' })).code, 200); const { token } = await C.source();
  const E = (ip, sys) => [...Array(10).fill(0).map(() => ({ type: 'login_failed', system: sys, account: 'ana', ip })), { type: 'login_ok', system: sys, account: 'ana', ip }]; await C.ingest(token, E(BAD, 'Core')); const b = (await C.state()).blocks.list[0]; assert.equal(b.state, 'proposed'); const admin = C.jar; C.jar = ''; await C.login({ email: 'aud@b.pe', password: 'otra-clave-larga-2' });
  for (const [p, x] of [[`/blocks/${b.id}/approve`, { minutes: 60 }], ['/blocks/stop', {}], ['/blocks/mode', { mode: 'off' }], ['/blocks/never', { v: BAD }]]) assert.equal((await C.call(p, x)).code, 403, p); assert.equal((await C.state()).blocks.never, undefined); C.jar = admin;
  assert.equal((await C.call(`/blocks/${b.id}/approve`, { minutes: 7 })).body.error, 'bad_minutes'); assert.equal((await C.call('/blocks/999/approve', { minutes: 60 })).code, 404); assert.equal((await C.call(`/blocks/${b.id}/approve`, { minutes: 60 })).body.state, 'active'); assert.equal(s.held.size, 1); assert.doesNotMatch(JSON.stringify(await C.state()) + C.out(), /clave-de-prueba/);
  await C.call('/assets', { name: 'Otro' }); assert.equal((await C.call('/drill', {})).code, 202); await wait(900); const d = (await C.state()).blocks.list.find((x) => x.drill); assert.equal(d.state, 'proposed'); assert.equal((await C.call(`/blocks/${d.id}/approve`, { minutes: 15 })).body.state, 'active'); assert.equal(s.held.size, 1, 'the drill did not reach CrowdSec'); await C.call('/pilot', { on: true }); assert.equal((await C.state()).blocks.mode, 'watch', 'a pilot starts by watching'); const html = await (await C.raw('/reporte/periodo', { headers: { cookie: C.jar } })).text(); assert.match(html, /habría propuesto bloquear/);
});
test('every blocking answer has words in both languages', () => { const T = {}; new Function('window', readFileSync(join(APP, 'public/text.js'), 'utf8'))(T); const src = readFileSync(join(APP, 'lib/blocks.mjs'), 'utf8') + readFileSync(join(APP, 'lib/enforcers.mjs'), 'utf8'), keys = new Set([...src.matchAll(/(?:pass\(|stop: |warn: |Error\(|err = |error=)'(\w+)'/g)].map((m) => m[1]).filter((k) => k !== 'error')); for (const s of ['would', 'spared', 'proposed', 'sending', 'active', 'failed', 'refused', 'expired', 'undone', 'lapsed', 'stopped']) keys.add('bs_' + s); for (const s of ['sending', 'ok', 'failed', 'unsure', 'lifted', 'stuck']) keys.add('bt_' + s); assert.ok(keys.size > 30); assert.deepEqual([...keys].filter((k) => T.TEXT[k]?.length !== 2), []); });
