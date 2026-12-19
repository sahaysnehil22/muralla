import { randomBytes } from 'node:crypto';
import { DAY, HOUR, Http, MIN, hmac, maskActor, maskText, rank, str } from './util.mjs';
import { RULES, evaluate, learn } from './rules.mjs';
import { post } from './net.mjs';

export const TASKS = ['sbs', 'scope', 'anpd', 'clients', 'second'];
export function openEngine({ store, cfg, secrets, audit, policy, alerts, now, log, changed }) {
  const { q, tx } = store;
  const assetId = (name) => { const n = str(name, 60) || 'Sin nombre', row = q('SELECT id FROM assets WHERE name=?').get(n); if (row) return row.id; if (q('SELECT count(*) n FROM assets').get().n >= 300) throw new Http(409, 'asset_limit'); return Number(q('INSERT INTO assets(name) VALUES(?)').run(n).lastInsertRowid); };
  let timers = [];
  const later = (fn, ms) => timers.push(setTimeout(() => Promise.resolve().then(fn).catch((e) => log('error', 'timer', { err: e.message })), ms));
  const E = {
    assetId, stopTimers: () => timers.forEach(clearTimeout),
    /* `e.asset` or `e.system` says where. Returns the event id, or null for a duplicate. */
    record(e) {
      const p = policy.get();
      if (!e.drill) { if (p.mask) { e.actor = maskActor(e.actor, secrets.maskKey); e.text = maskText(e.text); e.device = maskText(e.device); } }
      if (e.asset === undefined) e.asset = assetId(p.mask && !e.drill ? maskText(str(e.system, 60)) : e.system);
      e.crit = q('SELECT crit FROM assets WHERE id=?').get(e.asset)?.crit ?? 2;
      let id; try { id = Number(q('INSERT INTO events(ts,asset,source,type,level,actor,ip,n,text,ext,drill,country,asn,device,got) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(e.ts, e.asset, e.source, e.type, e.level, e.actor ?? null, e.ip ?? null, e.n || 0, e.text ?? null, e.ext ?? null, e.drill ? 1 : 0, e.country ?? null, e.asn ?? null, e.device ?? null, now()).lastInsertRowid); }
      catch (x) { if (/UNIQUE/.test(x.message)) return null; throw x; }
      const hits = evaluate(e, { q, t: p.t, tz: p.tz }).filter((h) => e.drill || !policy.muted(h.rule, e.actor)); learn(e, { q });
      if (hits.length) E.open(hits, e, id);
      changed(); return id;
    },
    open(hits, e, eventId) {
      const d = e.drill ? 1 : 0, personal = q('SELECT personal FROM assets WHERE id=?').get(e.asset)?.personal;
      const sevOf = (r) => (personal && ['export', 'volume', 'trickle'].includes(r) ? 'critical' : RULES[r].sev);
      hits = hits.map((h) => ({ ...h, sev: sevOf(h.rule) })).sort((a, b) => rank(b.sev) - rank(a.sev));
      const top = hits[0];
      const open = q('SELECT * FROM incidents WHERE closed IS NULL AND drill=? AND ((actor IS NOT NULL AND actor=?) OR (asset=? AND opened>?)) ORDER BY (actor IS NOT NULL AND actor=?) DESC,id DESC').get(d, e.actor ?? null, e.asset, now() - DAY, e.actor ?? null);
      let id = open?.id, news = [];
      const had = open ? new Set(q('SELECT rule FROM signals WHERE incident=?').all(id).map((r) => r.rule)) : new Set();
      if (!open) {
        id = Number(q('INSERT INTO incidents(opened,asset,rule,actor,n,drill,severity,first) VALUES(?,?,?,?,?,?,?,?)').run(now(), e.asset, top.rule, e.actor ?? null, e.type === 'export' ? total(top, e) : 0, d, top.sev, e.ts).lastInsertRowid);
        for (const k of TASKS) if (k !== 'sbs' || policy.get().sbs) q('INSERT INTO tasks(incident,k) VALUES(?,?)').run(id, k);
        audit.add('motor', 'incident_open', `#${id} ${top.rule} ${top.sev}`);
      }
      for (const h of hits) if (!had.has(h.rule)) { q('INSERT INTO signals(incident,ts,rule,severity,why) VALUES(?,?,?,?,?)').run(id, now(), h.rule, h.sev, JSON.stringify({ ...h.why, at: e.ts, event: eventId })); if (open) news.push(h); }
      for (const h of hits) if (had.has(h.rule) && h.why.value !== undefined) { const s = q('SELECT id,why FROM signals WHERE incident=? AND rule=? ORDER BY id DESC').get(id, h.rule), w = JSON.parse(s.why); if (typeof w.value === 'number' && h.why.value > w.value) q('UPDATE signals SET why=? WHERE id=?').run(JSON.stringify({ ...w, value: h.why.value }), s.id); }
      if (open && news.length) {
        const n = news[0], worse = rank(n.sev) > rank(open.severity) || (n.sev === open.severity && e.type === 'export' && !['export', 'volume', 'trickle'].includes(open.rule));
        if (worse) { q('UPDATE incidents SET rule=?,asset=?,n=?,severity=?,contained=CASE WHEN ? THEN NULL ELSE contained END,how=CASE WHEN ? THEN NULL ELSE how END WHERE id=?').run(n.rule, e.asset, e.type === 'export' ? total(n, e) : open.n, rank(n.sev) > rank(open.severity) ? n.sev : open.severity, open.contained ? 0 : 1, open.contained ? 0 : 1, id); if (!open.actor && e.actor) q('UPDATE incidents SET actor=? WHERE id=?').run(e.actor, id); }
        if (worse && open.ack) q('UPDATE incidents SET ack=NULL,ack_by=NULL,esc=0,esc_due=NULL WHERE id=?').run(id);
        audit.add('motor', 'incident_worse', `#${id} ${news.map((h) => h.rule).join(' ')}`);
      } else if (open && e.type === 'export') q('UPDATE incidents SET n=max(n,?) WHERE id=?').run(total(top, e), id);
      E.link(id, e, Math.max(30 * MIN, ...hits.map((h) => h.why.window || 0)));
      const extra = E.blocks?.propose(hits, e, id) || undefined;
      if (!open) alerts.fire('opened', id, { extra }); else if (news.length) alerts.fire('worse', id, { extra, tag: news.map((h) => h.rule).join('+') });
      const i = q('SELECT * FROM incidents WHERE id=?').get(id);
      if (!i.contained && i.actor && hits.some((h) => RULES[h.rule].auto)) {
        if (d) { if (hits.some((h) => h.rule === 'export')) later(() => E.contain(id, 'motor'), cfg.drillStep * 2); }
        else if (store.meta('auto') === '1' && !E.pilot().on) { if (q('SELECT protected FROM accounts WHERE actor=?').get(i.actor)?.protected) { audit.add('motor', 'contain_protected', `#${id}`); } else if (!pending.has(id)) { pending.add(id); store.later(() => E.contain(id, 'motor').finally(() => pending.delete(id))); } }
      }
    },
    /* Evidence is copied into the incident, so clearing old events never empties it. */
    link(id, e, win) {
      const d = e.drill ? 1 : 0;
      q('INSERT OR IGNORE INTO incident_events SELECT ?,id,ts,type,actor,ip,n,text FROM events WHERE drill=? AND actor IS NOT NULL AND actor=? AND ts BETWEEN ? AND ? ORDER BY ts DESC LIMIT 200').run(id, d, e.actor ?? null, e.ts - win, e.ts);
      q('INSERT OR IGNORE INTO incident_events SELECT ?,id,ts,type,actor,ip,n,text FROM events WHERE drill=? AND asset=? AND (actor IS NULL OR actor=?) AND ts BETWEEN ? AND ? ORDER BY ts DESC LIMIT 200').run(id, d, e.asset, e.actor ?? null, e.ts - 30 * MIN, e.ts);
      q('UPDATE incidents SET first=(SELECT min(ts) FROM incident_events WHERE incident=?) WHERE id=?').run(id, id);
    },
    async contain(id, who) {
      const i = q('SELECT * FROM incidents WHERE id=?').get(id);
      if (!i || i.contained || i.closed || !i.actor) return;
      let how = 'drill';
      if (!i.drill) {
        // A masked account name means nothing to the login system, so a person has to do it.
        if (!cfg.hook || /id-[0-9a-f]{8}/.test(i.actor)) { tx(() => { audit.add(who, 'contain_unavailable', `#${id}`); q("UPDATE incidents SET how='manual' WHERE id=?").run(id); }); return changed(); }
        const body = JSON.stringify({ id: `muralla-${id}-${i.actor}`, action: 'suspend_account', incident: id, account: i.actor, at: new Date(now()).toISOString() });
        try { await post(cfg.hook, body, { 'content-type': 'application/json', 'x-muralla-signature': hmac(cfg.hookKey, body) }, { allow: [...cfg.allowHosts, new URL(cfg.hook).hostname] }); how = 'sent'; }
        catch (x) { log('error', 'response webhook failed', { incident: id, err: x.message }); tx(() => { audit.add(who, 'contain_failed', `#${id} ${x.message}`); q("UPDATE incidents SET how='failed' WHERE id=?").run(id); alerts.fire('contain_failed', id, { tag: Math.floor(now() / HOUR) }); }); return changed(); }
      }
      tx(() => { if (q('UPDATE incidents SET contained=?,how=? WHERE id=? AND contained IS NULL').run(now(), how, id).changes) { audit.add(who, 'contained', `#${id} ${how}`); alerts.fire('contained', id); } });
      changed();
    },
    close(i, who, { benign = false, note = '', mute = false } = {}) {
      if (benign) { if (!str(note, 400)) throw new Http(400, 'note_needed'); }
      else {
        if (!i.contained && RULES[i.rule].suspend && i.actor && rank(i.severity) >= 2) throw new Http(409, 'not_contained');
        if (!i.drill && rank(i.severity) >= 2 && q('SELECT 1 x FROM tasks WHERE incident=? AND at IS NULL').get(i.id)) throw new Http(409, 'tasks_open');
      }
      tx(() => {
        q('UPDATE incidents SET closed=?,closed_by=?,benign=?,esc_due=NULL WHERE id=?').run(now(), who, benign ? 1 : 0, i.id);
        if (note) q('INSERT INTO notes(incident,ts,who,text) VALUES(?,?,?,?)').run(i.id, now(), who, maskText(str(note, 400)));
        audit.add(who, benign ? 'incident_benign' : 'incident_close', `#${i.id}`);
        if (benign && mute && i.actor) policy.mute(who, i.rule, i.actor);
        q("UPDATE outbox SET state='dropped' WHERE incident=? AND state='pending'").run(i.id);
        if (!benign && q("SELECT 1 x FROM outbox WHERE incident=? AND state='sent'").get(i.id)) alerts.fire('closed', i.id);
      });
    },
    pilot() { const s = Number(store.meta('pilot') || 0), days = Number(store.meta('pilotDays') || 90); return { on: !!s && now() < s + days * DAY, start: s || null, days, end: s ? s + days * DAY : null }; },
    drill(who) {
      if (q('SELECT 1 x FROM incidents WHERE drill=1 AND closed IS NULL').get() || Number(store.meta('drill') || 0) > now()) throw new Http(409, 'drill_running');
      const s = cfg.drillStep, ids = q('SELECT id FROM assets ORDER BY id').all().map((r) => r.id); if (ids.length < 2) throw new Http(409, 'no_assets');
      store.meta('drill', now() + s * 4); audit.add(who, 'drill_start');
      const door = ids[4] ?? ids[0], target = ids.slice(1).filter((x) => x !== door)[Math.floor(ids.length * 0.5)] ?? ids[1], run = randomBytes(3).toString('hex');
      const ev = (type, asset, level, n = 0) => tx(() => E.record({ ts: now(), asset, source: 'simulacro', type, level, actor: 'proveedor-' + run, ip: '203.0.113.24', n, drill: true })), many = Math.max(14, policy.get().t.fails);
      for (let i = 0; i < many; i++) later(() => ev('login_failed', door, 5), (i * s) / many);
      later(() => ev('login_ok', door, 8), s * 1.5); later(() => ev('export', target, 13, Math.max(1240, policy.get().t.export)), s * 2.8);
    },
  };
  const pending = new Set(), total = (h, e) => (h.rule === 'volume' ? h.why.value : e.n || 0);
  return E;
}
