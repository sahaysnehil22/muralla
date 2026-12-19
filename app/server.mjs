// Muralla server. Node 22.13+, no third-party packages.
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { accessSync, constants, readFileSync, statfsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EMAIL, HOUR, Http, MIN, DAY, SEV, maskText, same, sha, str } from './lib/util.mjs';
import { readConfig } from './lib/config.mjs';
import { openCore } from './lib/core.mjs';
import { KINDS, parse, readRows } from './lib/connectors.mjs';
import { LIMITS, SECTORS } from './lib/policy.mjs';
import { RULES } from './lib/rules.mjs';
import { TASKS } from './lib/engine.mjs';
import { whyText } from './lib/reports.mjs';
import { seedDemo } from './lib/demo.mjs';

const here = dirname(fileURLToPath(import.meta.url)), VERSION = JSON.parse(readFileSync(join(here, 'version.json'), 'utf8'));
const log = (level, msg, extra = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), level, msg, ...extra }));
const quit = (msg) => { log('fatal', msg); process.exit(1); };
const { cfg, bad } = readConfig(process.env, here);
if (bad.length) quit(bad.join('. '));
const [major, minor] = process.versions.node.split('.').map(Number); if (major !== 22 || minor < 13) log('warn', `tested with Node ${VERSION.node}; this is ${process.versions.node}`);

/* Live updates */
const streams = new Map(); let pending = null;
const changed = () => { pending ||= setTimeout(() => { pending = null; for (const r of streams.keys()) r.write('event: change\ndata: 1\n\n'); }, 80); };
let core; try { core = openCore(cfg, { log, changed, version: VERSION.version }); } catch (e) { quit(e.message); }
const { store, audit, policy, alerts, engine, sources, users, backups, reports, privacy, blocks } = core, { q, tx, meta } = store;
setInterval(() => { for (const [r, sid] of streams) { if (!q('SELECT 1 x FROM sessions WHERE id=? AND expires>?').get(sid, Date.now())) r.end(); else r.write(': ok\n\n'); } }, 20000).unref();

function importFlaws(rows, name) {
  let added = 0;
  for (const r of rows) {
    const sev = { critical: 'high', high: 'high', medium: 'medium', low: 'low' }[r.info?.severity], tpl = str(r['template-id'], 160); if (!sev || !tpl) continue;
    let host = str(r.host || r['matched-at'] || 'web', 200) || 'web'; try { host = new URL(host).hostname; } catch { /* already a bare host */ }
    added += Number(q('INSERT INTO weak(asset,title,level,source,found,ext) VALUES(?,?,?,?,?,?) ON CONFLICT(ext) DO UPDATE SET fixed=NULL,by=NULL WHERE fixed IS NOT NULL').run(engine.assetId(host), str(r.info.name, 160) || tpl, sev, 'nuclei', Date.now(), sha(tpl + '|' + (str(r['matched-at'], 500) || host))).changes);
  }
  meta('scan', Date.now()); audit.add(name, 'scan_import', `${added}`); changed(); return added;
}
function checks() {
  const chain = core.chain((audit.head()?.seq || 0) > 5000 ? 10 * MIN : 15000), now = Date.now(), n = (s, ...a) => q(s).get(...a).n, p = policy.get(), b = backups.status(), P = reports.pilot(90);
  const drillAt = q("SELECT max(ts) n FROM audit WHERE action='drill_start'").get().n, late = n("SELECT count(*) n FROM incidents i JOIN tasks t ON t.incident=i.id WHERE i.drill=0 AND t.k='sbs' AND t.at IS NULL AND i.closed IS NULL"), all = n('SELECT count(*) n FROM users WHERE disabled=0'), two = n('SELECT count(*) n FROM users WHERE totp_on=1 AND disabled=0'), scan = Number(meta('scan') || 0), review = Number(meta('review') || 0), old = n("SELECT count(*) n FROM weak WHERE fixed IS NULL AND level='high' AND found<?", now - 30 * DAY);
  return [
    { k: 'drill', art: p.sbs ? '13' : null, ok: !!drillAt && now - drillAt < 90 * DAY, at: drillAt }, ...(p.sbs ? [{ k: 'report', art: '15', ok: late === 0, n: late }] : []),
    { k: 'chain', ok: chain.ok, n: chain.ok ? chain.rows : chain.at }, { k: 'two', ok: two === all, n: two, of: all }, { k: 'review', ok: now - review < 183 * DAY, at: review || null },
    { k: 'logs', ok: cfg.retention >= 730, n: cfg.retention }, { k: 'restore', ok: !!b.restoreOk && now - b.restoreAt < 7 * DAY, at: b.restoreAt },
    { k: 'reach', ok: P.alerts.failed === 0 && alerts.contacts().some((c) => c.active && c.ready), n: P.alerts.failed }, { k: 'scan', ok: now - scan < 30 * DAY, at: scan || null }, { k: 'old', ok: old === 0, n: old }];
}
let checkAt = 0, checkKeep;
/* What the screen needs, in one read */
function state(me) {
  const now = Date.now(), p = policy.get();
  const inc = q('SELECT i.*,a.name,a.en FROM incidents i JOIN assets a ON a.id=i.asset ORDER BY i.id DESC LIMIT 60').all();
  const weak = q("SELECT w.*,a.name,a.en aen FROM weak w JOIN assets a ON a.id=w.asset ORDER BY w.fixed IS NOT NULL, CASE w.level WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, w.id LIMIT 500").all();
  const st = new Map(); for (const w of weak) if (!w.fixed && w.level !== 'low') st.set(w.asset, 'weak');
  for (const i of q('SELECT asset,contained,severity FROM incidents WHERE closed IS NULL ORDER BY contained IS NULL').all()) st.set(i.asset, i.contained ? 'held' : ['high', 'critical'].includes(i.severity) ? 'breach' : 'weak');
  for (const i of inc) { i.tasks = q('SELECT k,by,at FROM tasks WHERE incident=?').all(i.id).sort((a, b) => TASKS.indexOf(a.k) - TASKS.indexOf(b.k)); i.suspend = !!RULES[i.rule]?.suspend; }
  const since = now - DAY, act = new Map(q('SELECT asset,count(*) n FROM events WHERE ts>? GROUP BY asset').all(since).map((r) => [r.asset, r.n])), hours = Array.from({ length: 24 }, () => [0, 0]);
  for (const r of q("SELECT CAST((?-ts)/3600000 AS INTEGER) h,type,count(*) n FROM events WHERE ts>? AND type IN('login_ok','login_failed') GROUP BY h,type").all(now, since)) if (r.h >= 0 && r.h < 24) hours[23 - r.h][r.type === 'login_ok' ? 0 : 1] = r.n;
  if (now - checkAt > 5000) { checkKeep = checks(); checkAt = now; }
  const admin = me.role === 'admin', cs = alerts.contacts();
  return {
    hours, now, org: cfg.org, site: cfg.site, demo: cfg.demo, hook: !!cfg.hook, auto: meta('auto') === '1', pilot: engine.pilot(), sector: p.sector, drillUntil: Number(meta('drill') || 0), version: VERSION.version,
    me: { email: me.email, name: me.name, role: me.role, totp: !!me.totp_on }, reach: cs.filter((c) => c.active && c.ready).length, silent: q('SELECT name FROM sources WHERE silent IS NOT NULL AND revoked IS NULL').all().map((r) => r.name),
    assets: q('SELECT * FROM assets ORDER BY id').all().map((a) => ({ ...a, state: st.get(a.id) || 'calm', n: act.get(a.id) || 0 })),
    events: q('SELECT e.id,e.ts,e.asset,e.type,e.level,e.actor,e.ip,e.n,e.text,e.drill,e.source,a.name,a.en FROM events e JOIN assets a ON a.id=e.asset ORDER BY e.ts DESC,e.id DESC LIMIT 60').all(), incidents: inc, weak, checks: checkKeep, blocks: blocksView(admin),
    ...(admin ? { users: users.list(), sources: sources.list(), contacts: cs, policy: { sector: p.sector, t: p.t, custom: p.custom, quiet: p.quiet, escalate: p.escalate, cap: p.cap, mask: p.mask, drillAlerts: p.drillAlerts, mute: p.mute.filter((m) => m.until > now), limits: LIMITS, sectors: Object.fromEntries(Object.entries(SECTORS).map(([k, s]) => [k, [s.es, s.en]])) }, backup: backups.status(), anchors: backups.anchors() } : {}),
  };
}

const blocksView = (admin) => ({ mode: blocks.mode(), list: blocks.list(60), real: blocks.enforcers.map((x) => ({ name: x.name, undo: x.undo, fixed: x.fixed || null })), stats: blocks.stats(Date.now() - 90 * DAY), cap: policy.get().blockCap, ...(admin ? { never: blocks.never() } : {}) });

/* HTTP */
const files = {};
for (const [url, f, type] of [['/', 'index.html', 'text/html; charset=utf-8'], ['/app.css', 'app.css', 'text/css'], ['/report.css', 'report.css', 'text/css'], ['/app.js', 'app.js', 'text/javascript'], ['/text.js', 'text.js', 'text/javascript'], ['/relief.js', 'relief.js', 'text/javascript'], ['/host.woff2', 'host.woff2', 'font/woff2'], ['/icon.svg', 'icon.svg', 'image/svg+xml']]) { const body = readFileSync(join(here, 'public', f)); files[url] = { body, type, tag: '"' + createHash('sha256').update(body).digest('hex').slice(0, 20) + '"' }; }
const HEAD = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=()', ...(cfg.https ? { 'strict-transport-security': 'max-age=31536000' } : {}),
};
const buckets = new Map(); setInterval(() => { const t = Date.now(); for (const [k, b] of buckets) if (b.until < t) buckets.delete(k); }, MIN).unref();
const limit = (key, max, ms) => { const t = Date.now(); let b = buckets.get(key); if (!b || b.until < t) { if (buckets.size > 50000) buckets.clear(); buckets.set(key, (b = { n: 0, until: t + ms })); } if (++b.n > max) throw new Http(429, 'slow_down'); };
async function body(req, max) { const parts = []; let size = 0; if (Number(req.headers['content-length']) > max) throw new Http(413, 'too_big'); for await (const c of req) { size += c.length; if (size > max) throw new Http(413, 'too_big'); parts.push(c); } return Buffer.concat(parts).toString('utf8'); }
const json = async (req, max = 16384) => { try { const v = JSON.parse((await body(req, max)) || '{}'); if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0; return v; } catch (e) { if (e instanceof Http) throw e; throw new Http(400, 'bad_json'); } };
const send = (res, code, v, extra = {}) => { res.writeHead(code, { ...HEAD, 'content-type': 'application/json', 'cache-control': 'no-store', ...extra }); res.end(typeof v === 'string' ? v : JSON.stringify(v)); };
const CK = cfg.https ? '__Host-muralla' : 'muralla', cookie = (v, age) => `${CK}=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${cfg.https ? '; Secure' : ''}`;
const sidOf = (req) => { const m = (req.headers.cookie || '').split(/; */).find((c) => c.startsWith(CK + '=')); return m ? sha(m.slice(CK.length + 1)) : null; };
const need = (u, ...roles) => { if (!roles.includes(u.role)) throw new Http(403, 'not_allowed'); };
const ok = { ok: true };

async function ingest(req, res, path, ip) {
  if (req.method !== 'POST') throw new Http(405, 'method');
  limit('ingest:' + ip, 3000, MIN); const s = sources.auth(req.headers.authorization), flaws = !!KINDS[s.kind].flaws; limit('source:' + s.id, 1800, MIN);
  if (flaws !== (path === '/api/import/nuclei')) throw new Http(403, 'wrong_scope');
  const rows = readRows(await body(req, flaws ? 8 << 20 : 2 << 20), s.kind);
  if (flaws) return send(res, 200, { added: tx(() => { sources.heard(s, rows.length); return importFlaws(rows, s.name); }) });
  const list = parse(s.kind, rows, Date.now()); sources.allow(s, list);
  const n = tx(() => { const k = list.reduce((a, e) => a + (engine.record({ ...e, source: s.name, ext: e.ext ? `${s.id}:${e.ext}` : null }) ? 1 : 0), 0); sources.heard(s, k); return k; });
  if (q("SELECT 1 x FROM outbox WHERE state='pending' AND due<=? LIMIT 1").get(Date.now())) setImmediate(beat);
  send(res, 202, { accepted: n, duplicate: list.length - n });
}
function ready() {
  const bad = []; try { tx(() => meta('ready', Date.now())); } catch { bad.push('database'); } try { accessSync(cfg.data, constants.W_OK); const f = statfsSync(cfg.data); if (f.bavail * f.bsize < 200e6) bad.push('disk'); } catch { bad.push('disk'); }
  const b = backups.status(); if (b.at && Date.now() - b.at > 2 * DAY) bad.push('backup'); if (b.restoreAt && !b.restoreOk) bad.push('restore'); if (!core.chain(5 * MIN).ok) bad.push('log'); return bad;
}
/* method + path => [roles, handler]. No roles means any signed-in person. */
const A = ['admin'], W = ['admin', 'analyst'], id = (m) => Number(m[1]);
const incident = (m) => { const i = q('SELECT * FROM incidents WHERE id=?').get(id(m)); if (!i) throw new Http(404, 'not_found'); return i; };
const open = (m) => { const i = incident(m); if (i.closed) throw new Http(409, 'closed'); return i; };
const ROUTES = [
  ['GET', /^\/api\/state$/, null, ({ me }) => state(me)],
  ['GET', /^\/api\/version$/, null, () => ({ ...VERSION, running: process.versions.node, schema: q('PRAGMA user_version').get().user_version })],
  ['GET', /^\/api\/audit$/, null, ({ url }) => { const before = Number(url.searchParams.get('before')) || 1e15, size = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 100)); return { rows: q('SELECT seq,ts,who,action,detail,hash FROM audit WHERE seq<? ORDER BY seq DESC LIMIT ?').all(before, size), check: core.chain(0), anchors: backups.anchors() }; }],
  ['GET', /^\/api\/incidents$/, null, ({ url }) => { const before = Number(url.searchParams.get('before')) || 1e15, size = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50)); return { rows: q('SELECT i.*,a.name,a.en FROM incidents i JOIN assets a ON a.id=i.asset WHERE i.id<? ORDER BY i.id DESC LIMIT ?').all(before, size) }; }],
  ['GET', /^\/api\/incidents\/(\d{1,9})$/, null, ({ m }) => { const i = incident(m); return { blocks: blocks.of(i.id), events: q('SELECT event id,ts,type,actor,ip,n,text FROM incident_events WHERE incident=? ORDER BY ts,event').all(i.id), log: q('SELECT ts,who,action,detail FROM audit WHERE (detail=? OR detail LIKE ?) ORDER BY seq').all('#' + i.id, `#${i.id} %`), signals: q('SELECT rule,severity,ts,why FROM signals WHERE incident=? ORDER BY id').all(i.id).map((s) => ({ ...s, why: JSON.parse(s.why), text: whyText(s.rule, JSON.parse(s.why)), mitre: RULES[s.rule]?.mitre || [] })), notes: q('SELECT ts,who,text FROM notes WHERE incident=? ORDER BY id').all(i.id), alerts: q('SELECT o.kind,o.state,o.sent,o.due,o.tries,o.error,c.name,c.channel FROM outbox o LEFT JOIN contacts c ON c.id=o.contact WHERE o.incident=? ORDER BY o.id').all(i.id) }; }],
  ['POST', /^\/api\/incidents\/(\d{1,9})\/ack$/, W, ({ m, me }) => { alerts.ack(open(m).id, me.email); return ok; }],
  ['POST', /^\/api\/incidents\/(\d{1,9})\/contain$/, W, async ({ m, me, b }) => { const i = open(m); if (b.manual && !i.drill) tx(() => { if (q("UPDATE incidents SET contained=?,how='manual_done' WHERE id=? AND contained IS NULL").run(Date.now(), i.id).changes) { audit.add(me.email, 'contained', `#${i.id} manual`); alerts.fire('contained', i.id); } }); else { if (i.actor && q('SELECT protected FROM accounts WHERE actor=?').get(i.actor)?.protected && !b.force) throw new Http(409, 'protected'); await engine.contain(i.id, me.email); } return ok; }],
  ['POST', /^\/api\/incidents\/(\d{1,9})\/task$/, W, ({ m, me, b }) => { const i = open(m); if (!q('SELECT 1 x FROM tasks WHERE incident=? AND k=?').get(i.id, String(b.k))) throw new Http(400, 'bad_task'); tx(() => { q('UPDATE tasks SET by=?,at=? WHERE incident=? AND k=?').run(b.done ? me.email : null, b.done ? Date.now() : null, i.id, b.k); audit.add(me.email, b.done ? 'task_done' : 'task_undone', `#${i.id} ${b.k}`); }); return ok; }],
  ['POST', /^\/api\/incidents\/(\d{1,9})\/close$/, W, ({ m, me, b }) => { engine.close(open(m), me.email, { note: str(b.note, 400) || '' }); return ok; }],
  ['POST', /^\/api\/incidents\/(\d{1,9})\/benign$/, W, ({ m, me, b }) => { if (b.mute) need(me, 'admin'); engine.close(open(m), me.email, { benign: true, note: b.note, mute: !!b.mute }); return ok; }],
  ['POST', /^\/api\/incidents\/(\d{1,9})\/hold$/, A, ({ m, me, b }) => { const i = incident(m); tx(() => { q('UPDATE incidents SET hold=? WHERE id=?').run(b.on ? 1 : 0, i.id); audit.add(me.email, b.on ? 'hold_on' : 'hold_off', `#${i.id}`); }); return ok; }],
  ['POST', /^\/api\/incidents\/(\d{1,9})\/note$/, W, ({ m, me, b }) => { const i = incident(m), t = str(b.text, 400); if (!t) throw new Http(400, 'note_needed'); tx(() => { q('INSERT INTO notes(incident,ts,who,text) VALUES(?,?,?,?)').run(i.id, Date.now(), me.email, maskText(t)); audit.add(me.email, 'note', `#${i.id}`); }); return ok; }],
  ['POST', /^\/api\/weak\/(\d{1,9})$/, W, ({ m, me, b }) => { if (!q('SELECT 1 x FROM weak WHERE id=?').get(id(m))) throw new Http(404, 'not_found'); tx(() => { q('UPDATE weak SET fixed=?,by=? WHERE id=?').run(b.fixed ? Date.now() : null, b.fixed ? me.email : null, id(m)); audit.add(me.email, b.fixed ? 'weak_fixed' : 'weak_reopened', m[1]); }); return ok; }],
  ['POST', /^\/api\/drill$/, W, ({ me }) => { engine.drill(me.email); return ok; }, 202],
  ['POST', /^\/api\/auto$/, A, ({ me, b }) => { if (b.on && engine.pilot().on) throw new Http(409, 'pilot_on'); if (b.on && !cfg.hook && !cfg.demo) throw new Http(409, 'no_hook'); meta('auto', b.on ? 1 : 0); audit.add(me.email, 'auto', b.on ? 'on' : 'off'); return ok; }],
  ['POST', /^\/api\/pilot$/, A, async ({ me, b }) => { if (b.on && blocks.mode() === 'approve') await blocks.setMode('watch', me.email); tx(() => { if (b.on) { meta('pilot', Date.now()); meta('pilotDays', 90); meta('auto', 0); } else meta('pilot', 0); audit.add(me.email, b.on ? 'pilot_on' : 'pilot_off'); }); return ok; }],
  ['POST', /^\/api\/blocks\/(\d{1,9})\/approve$/, W, ({ m, me, b }) => blocks.approve(id(m), me.email, { minutes: b.minutes, force: b.force === true })],
  ['POST', /^\/api\/blocks\/(\d{1,9})\/refuse$/, W, ({ m, me, b }) => { blocks.refuse(id(m), me.email, b.note); return ok; }],
  ['POST', /^\/api\/blocks\/(\d{1,9})\/lift$/, W, ({ m, me }) => blocks.lift(id(m), me.email)],
  ['POST', /^\/api\/blocks\/mode$/, A, async ({ me, b }) => { await blocks.setMode(b.mode, me.email); return ok; }],
  ['POST', /^\/api\/blocks\/stop$/, W, ({ me }) => blocks.stop(me.email)],
  ['POST', /^\/api\/blocks\/check$/, A, async ({ me }) => { limit('blockcheck', 10, 10 * MIN); return { rows: await blocks.check(me.email) }; }],
  ['POST', /^\/api\/blocks\/never$/, A, ({ me, b }) => { if (b.remove) blocks.dropNever(b.v, me.email); else blocks.addNever(b.v, b.note, me.email); return ok; }],
  ['GET', /^\/api\/pilot$/, null, () => reports.pilot(90)],
  ['POST', /^\/api\/review$/, A, ({ me }) => { tx(() => { meta('review', Date.now()); audit.add(me.email, 'access_review', users.list().filter((u) => !u.disabled).map((u) => `${u.email} ${u.role}`).join(', ')); }); checkAt = 0; return ok; }],
  ['POST', /^\/api\/assets$/, A, ({ me, b }) => { const n = str(b.name, 61) || ''; if (n.length < 2 || n.length > 60) throw new Http(400, 'bad_name'); if (q('SELECT 1 x FROM assets WHERE name=?').get(n)) throw new Http(409, 'exists'); engine.assetId(n); audit.add(me.email, 'asset_add', n); return ok; }, 201],
  ['POST', /^\/api\/assets\/(\d{1,9})$/, A, ({ m, me, b }) => { const a = q('SELECT * FROM assets WHERE id=?').get(id(m)); if (!a) throw new Http(404, 'not_found'); const crit = b.crit === undefined ? a.crit : Number(b.crit), per = b.personal === undefined ? a.personal : b.personal ? 1 : 0; if (![1, 2, 3].includes(crit)) throw new Http(400, 'bad_policy'); tx(() => { q('UPDATE assets SET crit=?,personal=? WHERE id=?').run(crit, per, a.id); audit.add(me.email, 'asset_change', `${a.name} importancia ${a.crit} -> ${crit}, datos personales ${a.personal} -> ${per}`); }); return ok; }],
  ['GET', /^\/api\/accounts$/, W, ({ url }) => ({ rows: q("SELECT actor,kind,protected,first,last,oks FROM accounts WHERE instr(lower(actor),lower(?))>0 ORDER BY (kind<>'staff' OR protected=1) DESC,last DESC LIMIT 100").all(String(url.searchParams.get('find') || '').slice(0, 120)) })],
  ['POST', /^\/api\/accounts$/, A, ({ me, b }) => { const a = str(b.actor), kind = b.kind || 'staff'; if (!a || !['staff', 'supplier', 'service'].includes(kind)) throw new Http(400, 'bad_user'); tx(() => { q('INSERT INTO accounts(actor,kind,protected) VALUES(?,?,?) ON CONFLICT(actor) DO UPDATE SET kind=excluded.kind,protected=excluded.protected').run(a, kind, b.protected ? 1 : 0); audit.add(me.email, 'account_kind', `${a} ${kind}${b.protected ? ' protegida' : ''}`); }); return ok; }],
  ['POST', /^\/api\/policy$/, A, ({ me, b }) => { policy.update(me.email, b); checkAt = 0; return ok; }],
  ['POST', /^\/api\/unmute$/, A, ({ me, b }) => { policy.unmute(me.email, b.rule, b.actor); return ok; }],
  ['POST', /^\/api\/sources$/, A, ({ me, b }) => sources.add(me.email, b), 201],
  ['POST', /^\/api\/sources\/(\d{1,9})\/(rotate|revoke)$/, A, ({ m, me }) => sources[m[2]](me.email, id(m)) || ok],
  ['POST', /^\/api\/contacts$/, A, ({ me, b }) => alerts.addContact(me.email, b), 201],
  ['POST', /^\/api\/contacts\/(\d{1,9})\/(test|remove)$/, A, async ({ m, me }) => { if (m[2] === 'remove') { alerts.removeContact(me.email, id(m)); return ok; } limit('test:' + me.id, 10, 10 * MIN); return alerts.test(me.email, id(m)); }],
  ['POST', /^\/api\/users$/, A, ({ me, b }) => users.invite(me.email, b), 201],
  ['POST', /^\/api\/users\/(\d{1,9})$/, A, ({ m, me, b }) => { users.change(me, id(m), b); return ok; }],
  ['POST', /^\/api\/users\/(\d{1,9})\/reset$/, A, ({ m, me }) => users.reset(me.email, id(m))],
  ['POST', /^\/api\/totp\/start$/, null, ({ me }) => users.totpStart(me)],
  ['POST', /^\/api\/totp\/confirm$/, null, ({ me, b }) => { limit('totp:' + me.id, 8, 10 * MIN); return users.totpConfirm(me, b.code); }],
  ['POST', /^\/api\/backup$/, A, ({ me }) => { limit('backup', 6, HOUR); audit.add(me.email, 'backup_asked'); const r = backups.run(); const t = r.ok ? backups.test() : r; checkAt = 0; return { ok: t.ok, error: t.error }; }],
  ['POST', /^\/api\/privacy\/export$/, A, ({ me, b }) => { if (!str(b.account)) throw new Http(400, 'bad_user'); return privacy.find(me.email, b.account); }],
  ['POST', /^\/api\/privacy\/erase$/, A, ({ me, b }) => { const r = privacy.erase(me.email, b.account, b.reason); if (!r) throw new Http(400, 'note_needed'); if (r.held.length) throw new Http(409, 'on_hold'); return r; }],
];
async function api(req, res, url, ip) {
  const path = url.pathname, M = req.method;
  if (path === '/api/health') { q('SELECT 1 x').get(); return send(res, 200, ok); }
  if (path === '/api/ready') { limit('ready:' + ip, 60, MIN); const b = ready(); return send(res, b.length ? 503 : 200, { ok: !b.length }); }
  if (path === '/api/metrics') { if (!cfg.metrics) throw new Http(404, 'not_found'); limit('metrics:' + ip, 60, MIN); if (!same(req.headers.authorization || '', 'Bearer ' + cfg.metrics)) throw new Http(401, 'bad_token'); res.writeHead(200, { ...HEAD, 'content-type': 'text/plain; version=0.0.4', 'cache-control': 'no-store' }); return res.end(reports.metrics()); }
  if (path === '/api/ingest' || path === '/api/import/nuclei') return ingest(req, res, path, ip);
  limit('api:' + ip, 600, MIN);
  if (M !== 'GET') { const o = req.headers.origin; let host; try { host = o && new URL(o).host; } catch { host = 'bad'; } if (req.headers['x-muralla'] !== '1' || (o && host !== req.headers.host)) throw new Http(403, 'origin'); }
  if (M === 'POST' && path === '/api/login') { limit('login:' + ip, 20, 10 * MIN); const tok = await users.login(await json(req), ip); return send(res, 200, ok, { 'set-cookie': cookie(tok, 8 * 3600) }); }
  if (M === 'POST' && path === '/api/accept') { limit('accept:' + ip, 10, 10 * MIN); const b = await json(req); return send(res, 200, await users.accept(b.token, b.password)); }
  if (path === '/api/hello') return send(res, 200, { org: cfg.org, demo: cfg.demo });
  const me = users.session(sidOf(req)); limit('user:' + me.id, 600, MIN);
  if (path === '/api/stream' && M === 'GET') { if ([...streams.values()].filter((s) => s === me.sid).length >= 6) throw new Http(429, 'slow_down'); res.writeHead(200, { ...HEAD, 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }); res.write('retry: 2000\nevent: change\ndata: 1\n\n'); streams.set(res, me.sid); return req.on('close', () => streams.delete(res)); }
  if (path === '/api/logout' && M === 'POST') { q('DELETE FROM sessions WHERE id=?').run(me.sid); audit.add(me.email, 'logout'); for (const [r, s] of streams) if (s === me.sid) r.end(); return send(res, 200, ok, { 'set-cookie': cookie('', 0) }); }
  if (path === '/api/evidence' && M === 'GET') { need(me, 'admin', 'auditor'); limit('evidence', 6, HOUR); audit.add(me.email, 'evidence_export'); return send(res, 200, reports.evidence(), { 'content-disposition': 'attachment; filename="muralla-evidencia.json"' }); }
  let other = false;
  for (const [method, re, roles, fn, code = 200] of ROUTES) {
    const m = path.match(re); if (!m) continue; if (method !== M) { other = true; continue; }
    if (roles) need(me, ...roles); const b = M === 'POST' ? await json(req) : {}, r = await fn({ m, me, b, url }); if (M === 'POST') changed(); return send(res, code, r);
  }
  throw other ? new Http(405, 'method') : new Http(404, 'not_found');
}
const server = http.createServer({ requestTimeout: 30000, headersTimeout: 10000, maxHeaderSize: 16384 }, async (req, res) => {
  const ip = (cfg.proxy && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim().slice(0, 45)) || req.socket.remoteAddress;
  try {
    let url; try { url = new URL('http://x' + (req.url.startsWith('/') ? req.url : '/')); } catch { throw new Http(400, 'bad_url'); }
    const path = url.pathname; if (path.startsWith('/api/')) return await api(req, res, url, ip);
    const rep = req.method === 'GET' && path.match(/^\/reporte\/(?:incidente\/(\d{1,9})|periodo)$/);
    if (rep) { limit('api:' + ip, 600, MIN); let me; try { me = users.session(sidOf(req)); } catch { res.writeHead(302, { ...HEAD, location: '/' }); return res.end(); } const html = rep[1] ? reports.incident(Number(rep[1])) : reports.period(Math.min(365, Math.max(1, Number(url.searchParams.get('dias')) || 90))); if (!html) throw new Http(404, 'not_found'); audit.add(me.email, 'report', rep[1] ? '#' + rep[1] : 'periodo'); res.writeHead(200, { ...HEAD, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(html); }
    const f = files[path]; if (!f || !['GET', 'HEAD'].includes(req.method)) throw new Http(404, 'not_found');
    const h = { ...HEAD, 'content-type': f.type, etag: f.tag, 'cache-control': 'no-cache' }; if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, h); return res.end(); }
    res.writeHead(200, h); res.end(req.method === 'HEAD' ? undefined : f.body);
  } catch (e) {
    const known = e instanceof Http, full = /full|SQLITE_FULL|ENOSPC/i.test(e.message || ''); if (!known) log('error', 'request', { path: req.url?.split('?')[0].slice(0, 200), err: e.message });
    if (res.headersSent) return res.end(); send(res, known ? e.code : full ? 507 : 500, { error: known ? e.message : full ? 'disk_full' : 'server' }, known && e.code === 413 ? { connection: 'close' } : {});
  }
});

/* First run */
if (!q('SELECT 1 x FROM users').get()) {
  let pw = cfg.password; const email = cfg.email || (cfg.demo ? 'demo@muralla.test' : '');
  if (!cfg.demo && (!EMAIL.test(email) || pw.length < 12)) quit('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters) for the first start');
  if (!pw) { pw = randomBytes(9).toString('base64url'); console.log(`\n  Demo sign-in   ${email}   ${pw}\n`); }
  await users.create(email, cfg.demo ? 'Equipo demo' : email, 'admin', pw); audit.add('sistema', 'user_add', `${email} admin`);
}
if (cfg.demo && !q('SELECT 1 x FROM assets').get()) seedDemo(core);
meta('drill', 0); for (const i of q('SELECT id FROM incidents WHERE drill=1 AND contained IS NULL AND closed IS NULL').all()) engine.contain(i.id, 'motor');
const beat = () => core.tick().catch((e) => log('error', 'tick', { err: e.message }));
const pulse = setInterval(beat, 5000);
const stop = () => { log('info', 'stopping'); clearInterval(pulse); for (const r of streams.keys()) r.end(); server.close(() => { core.close(); process.exit(0); }); server.closeIdleConnections(); setTimeout(() => process.exit(0), 4000).unref(); };
process.on('SIGTERM', stop); process.on('SIGINT', stop); process.on('unhandledRejection', (e) => log('error', 'unhandled', { err: String(e?.message || e) }));
server.on('error', (e) => quit(e.code === 'EADDRINUSE' ? `Port ${cfg.port} is already in use` : e.message));
server.listen(cfg.port, cfg.host, () => { log('info', 'listening', { url: `http://${cfg.host}:${cfg.port}`, version: VERSION.version, demo: cfg.demo }); beat(); });
