import { BlockList, isIP } from 'node:net';
import { DAY, HOUR, Http, MIN, maskText, str } from './util.mjs';
import { isInside } from './net.mjs';

/* Blocking an address, always decided by a person.
   off: nothing. watch: writes down what it would have asked for. approve: proposes, and a person presses the button.
   There is no automatic mode on purpose: see docs/PRODUCTION_GATES.md. */
export const MODES = ['off', 'watch', 'approve'];
export const MINUTES = [15, 60, 240, 1440];
const PROPOSES = new Set(['takeover', 'guess', 'spray']), DOC = new BlockList(); DOC.addSubnet('203.0.113.0', 24, 'ipv4');
const family = (ip) => (isIP(ip) === 6 ? 'ipv6' : 'ipv4');
export function range(text) {
  const [ip, bits, more] = String(text || '').trim().split('/'), f = isIP(ip), top = f === 6 ? 128 : 32; if (!f || more !== undefined || /%/.test(ip)) return null;
  const n = bits === undefined ? top : /^\d{1,3}$/.test(bits) ? Number(bits) : -1; if (n < (f === 6 ? 16 : 8) || n > top || (f === 6 && isInside(ip))) return null;
  return { ip, bits: n, v: `${ip}/${n}` };
}
export function openBlocks({ store, cfg, audit, alerts, policy, engine, enforcers, now, log, changed }) {
  const { q, tx, meta } = store, live = "('sending','active')";
  if (!meta('blocks')) meta('blocks', cfg.demo ? 'approve' : 'watch');
  const mode = () => meta('blocks'), real = () => enforcers.length > 0, one = (id) => { const b = q('SELECT * FROM blocks WHERE id=?').get(id); if (!b) throw new Http(404, 'not_found'); return b; };
  const set = (id, o) => { const k = Object.keys(o); q(`UPDATE blocks SET ${k.map((x) => x + '=?').join(',')} WHERE id=?`).run(...Object.values(o), id); };
  const targets = (id) => q('SELECT name,state,ref,error,until FROM block_targets WHERE block=? ORDER BY name').all(id);
  const pass = (err) => { throw new Http(409, err); };

  /* Reasons never to block. The first group cannot be skipped; the second asks the person to confirm. */
  function guard(ip, drill) {
    if (!isIP(ip) || /%/.test(ip)) return { stop: 'block_bad_ip' };
    if (isInside(ip) && !((drill || cfg.demo) && isIP(ip) === 4 && DOC.check(ip, 'ipv4'))) return { stop: 'block_inside' };
    const L = new BlockList(); for (const r of q('SELECT v FROM never_block').all()) { const x = range(r.v); L.addSubnet(x.ip, x.bits, family(x.ip)); }
    if (L.check(ip, family(ip))) return { stop: 'block_never' };
    if (q('SELECT 1 x FROM login_ips WHERE ip=? AND ts>? LIMIT 1').get(ip, now() - 30 * DAY)) return { stop: 'block_team' };
    if (drill) return {};
    const who = q("SELECT DISTINCT e.actor a, coalesce(c.protected,0) p FROM events e LEFT JOIN accounts c ON c.actor=e.actor WHERE e.ip=? AND e.type='login_ok' AND e.drill=0 AND e.actor IS NOT NULL AND e.ts>? LIMIT 200").all(ip, now() - 30 * DAY);
    if (who.some((w) => w.p)) return { warn: 'block_protected' };
    if (who.length >= 3) return { warn: 'block_shared' };
    if (q("SELECT 1 x FROM events WHERE ip=? AND type='login_ok' AND drill=0 AND ts BETWEEN ? AND ? LIMIT 1").get(ip, now() - 60 * DAY, now() - DAY)) return { warn: 'block_known' };
    return {};
  }
  /* Which address did the guessing. The one that finally got in may be the real owner, so it is not taken for granted. */
  function suspects(hit, e) {
    if (hit.rule === 'spray') return [e.ip];
    const rows = q('SELECT ip,count(*) n FROM events WHERE actor=? AND type=? AND ts BETWEEN ? AND ? AND drill=? AND ip IS NOT NULL GROUP BY ip ORDER BY n DESC LIMIT 3').all(e.actor, 'login_failed', e.ts - hit.why.window, e.ts, e.drill ? 1 : 0);
    return rows.filter((r) => r.n >= Math.max(5, hit.why.limit / 2)).map((r) => r.ip);
  }
  const B = {
    mode, targets, guard, enforcers,
    /* Called inside the same transaction that opens or worsens the incident. Returns a sentence for the alert. */
    propose(hits, e, incident) {
      if (mode() === 'off') return '';
      const d = e.drill ? 1 : 0, asked = [];
      for (const hit of hits) if (PROPOSES.has(hit.rule)) for (const ip of suspects(hit, e)) {
        if (q('SELECT 1 x FROM blocks WHERE ip=? AND drill=? AND (incident=? OR state IN' + live + ')').get(ip, d, incident) || q('SELECT count(*) n FROM blocks WHERE incident=?').get(incident).n >= 5) continue;
        const g = guard(ip, d), state = g.stop ? 'spared' : mode() === 'approve' ? 'proposed' : 'would';
        const id = Number(q('INSERT INTO blocks(ip,incident,rule,mode,state,minutes,created,warn,drill) VALUES(?,?,?,?,?,?,?,?,?)').run(ip, incident, hit.rule, mode(), state, 60, now(), g.stop || g.warn || null, d).lastInsertRowid);
        audit.add('motor', `block_${state}`, `#${incident} ${ip} bloqueo ${id}${g.stop || g.warn ? ' ' + (g.stop || g.warn) : ''}`); if (state === 'proposed') asked.push(ip);
      }
      return asked.length ? `Hay un bloqueo propuesto para ${asked.join(' y ')}. No se aplica hasta que una persona lo apruebe.` : '';
    },
    async approve(id, who, { minutes = 60, force = false } = {}) {
      const b = one(id); minutes = Number(minutes); if (!MINUTES.includes(minutes)) throw new Http(400, 'bad_minutes');
      if (mode() !== 'approve') pass('block_mode'); if (b.state !== 'proposed') pass('block_done'); if (!b.drill && !cfg.demo && !real()) pass('no_enforcer');
      const g = guard(b.ip, b.drill); if (g.stop) pass(g.stop); if (g.warn && !force) pass(g.warn);
      const pretend = b.drill || cfg.demo, list = pretend ? [] : enforcers;
      if (!pretend && q("SELECT count(*) n FROM blocks WHERE drill=0 AND decided>? AND state IN('sending','active','failed','expired','undone')").get(now() - HOUR).n >= policy.get().blockCap) pass('block_cap');
      tx(() => { if (one(id).state !== 'proposed') pass('block_done'); set(id, { state: 'sending', minutes, decided: now(), decided_by: who }); for (const x of list) q("INSERT INTO block_targets(block,name,state) VALUES(?,?,'sending')").run(id, x.name); audit.add(who, 'block_approved', `#${b.incident} ${b.ip} bloqueo ${id}, ${minutes} min${g.warn ? ', confirmado pese a ' + g.warn : ''}`); });
      changed();
      if (pretend) { tx(() => { set(id, { state: 'active', applied: now(), until: now() + minutes * MIN }); audit.add('motor', 'block_pretend', `#${b.incident} ${b.ip}`); }); changed(); return B.view(one(id)); }
      const said = await Promise.all(list.map(async (x) => { try { return { x, ...(await x.block(b.ip, minutes * 60, maskText(`Muralla, incidente ${b.incident}`))) }; } catch (e) { return { x, error: e.message, maybe: e.maybe || /timeout|ECONNRESET|socket/i.test(e.message) }; } }));
      // Someone may have pressed the emergency stop while the orders were travelling.
      const late = one(id).state !== 'sending';
      tx(() => {
        for (const r of said) { q('UPDATE block_targets SET state=?,ref=?,error=?,until=? WHERE block=? AND name=?').run(r.error ? (r.maybe ? 'unsure' : 'failed') : 'ok', r.ref ?? null, r.error || r.some || null, r.until ?? null, id, r.x.name); audit.add('motor', r.error ? 'block_failed' : 'block_applied', `#${b.incident} ${b.ip} ${r.x.name}${r.error ? ' ' + r.error : ''}`); }
        const good = said.filter((r) => !r.error); if (late) return;
        set(id, good.length ? { state: 'active', applied: now(), until: Math.max(...good.map((r) => r.until)) } : { state: 'failed' });
        if (good.length < said.length) alerts.system(`block:${id}`, 'high', good.length ? 'Un bloqueo quedó a medias' : 'No se pudo bloquear una dirección', `${b.ip}, incidente ${b.incident}. ${said.filter((r) => r.error).map((r) => `${r.x.name}: ${r.error}`).join('. ')}. Bloquéela a mano en el firewall si sigue siendo necesario.`);
      });
      if (late) await B.lift(id, 'motor').catch(() => {});
      changed(); return B.view(one(id));
    },
    refuse(id, who, note) { const b = one(id), n = str(note, 300); if (b.state !== 'proposed') pass('block_done'); if (!n) throw new Http(400, 'note_needed'); tx(() => { set(id, { state: 'refused', decided: now(), decided_by: who, note: maskText(n) }); audit.add(who, 'block_refused', `#${b.incident} ${b.ip} bloqueo ${id}`); }); changed(); },
    /* Sends the order to end it. Says so honestly where that is impossible. */
    async lift(id, who) {
      const b = one(id), T = targets(id).filter((t) => ['ok', 'unsure', 'sending', 'stuck'].includes(t.state)); if (!['active', 'failed', 'stopped'].includes(b.state) || (b.state !== 'active' && !T.length)) pass('block_done');
      let left = 0;
      for (const t of T) {
        if (t.until && t.until <= now()) continue;
        const x = enforcers.find((y) => y.name === t.name); let err = null;
        if (!x) err = 'no_enforcer'; else if (!x.undo) err = 'ends_alone'; else try { await x.unblock(b.ip, t.ref); } catch (e) { err = e.message; }
        tx(() => { q('UPDATE block_targets SET state=?,error=? WHERE block=? AND name=?').run(err ? 'stuck' : 'lifted', err, id, t.name); audit.add(who, err ? 'block_stuck' : 'block_lifted', `#${b.incident} ${b.ip} ${t.name}${err ? ' ' + err : ''}`); }); if (err) left++;
      }
      tx(() => { set(id, { state: left ? 'active' : 'undone', undone: now(), undone_by: who }); if (!T.length) audit.add(who, 'block_lifted', `#${b.incident} ${b.ip}`); });
      changed(); return { left, block: B.view(one(id)) };
    },
    async setMode(m, who) {
      if (!MODES.includes(m)) throw new Http(400, 'bad_policy');
      if (m === 'approve' && !cfg.demo) { if (!real()) pass('no_enforcer'); for (const x of enforcers) try { await x.check(); } catch (e) { audit.add(who, 'block_check_failed', `${x.name} ${e.message}`); pass('enforcer_down'); } }
      tx(() => { audit.add(who, 'block_mode', `${mode()} -> ${m}`); meta('blocks', m); if (m !== 'approve') for (const b of q("SELECT id,incident,ip FROM blocks WHERE state='proposed'").all()) { set(b.id, { state: 'lapsed' }); audit.add('motor', 'block_lapsed', `#${b.incident} ${b.ip}`); } }); changed();
    },
    /* The emergency stop: no new blocks, and every current one is asked to end. */
    async stop(who) {
      audit.add(who, 'block_stop'); await B.setMode('watch', who);
      q("UPDATE blocks SET state='stopped' WHERE state='sending'").run();
      const all = q("SELECT id FROM blocks WHERE state='active'").all(); let left = 0; for (const { id } of all) left += (await B.lift(id, who)).left ? 1 : 0; return { lifted: all.length - left, left };
    },
    async check(who) { const out = []; for (const x of enforcers) { let err = null; try { await x.check(); } catch (e) { err = e.message; } out.push({ name: x.name, ok: !err, error: err }); audit.add(who, err ? 'block_check_failed' : 'block_check', `${x.name}${err ? ' ' + err : ''}`); } return out; },
    never: () => q('SELECT v,note,by,ts FROM never_block ORDER BY ts').all(),
    addNever(v, note, who) { const r = range(v); if (!r) throw new Http(400, 'bad_range'); if (q('SELECT count(*) n FROM never_block').get().n >= 200) throw new Http(409, 'too_many'); tx(() => { q('INSERT INTO never_block VALUES(?,?,?,?) ON CONFLICT(v) DO UPDATE SET note=excluded.note').run(r.v, str(note, 80), who, now()); audit.add(who, 'never_add', r.v); }); },
    dropNever(v, who) { tx(() => { if (!q('DELETE FROM never_block WHERE v=?').run(String(v)).changes) throw new Http(404, 'not_found'); audit.add(who, 'never_drop', String(v)); }); },
    view: (b) => ({ ...b, targets: targets(b.id) }),
    list: (n = 100) => q("SELECT b.*,i.benign FROM blocks b JOIN incidents i ON i.id=b.incident ORDER BY b.state IN('proposed','sending','active') DESC,b.id DESC LIMIT ?").all(n).map(B.view),
    of: (incident) => q('SELECT * FROM blocks WHERE incident=? ORDER BY id').all(incident).map(B.view),
    /* What the pilot needs: how many times it would have acted, and how many of those turned out to be false alarms. */
    stats(since) { const R = q('SELECT b.state,b.warn,b.leak,i.benign FROM blocks b JOIN incidents i ON i.id=b.incident WHERE b.drill=0 AND b.created>?').all(since), n = (f) => R.filter(f).length, cand = (b) => b.state !== 'spared'; return { mode: mode(), candidates: n(cand), wrong: n((b) => cand(b) && b.benign), spared: n((b) => b.state === 'spared'), applied: n((b) => ['active', 'expired', 'undone'].includes(b.state)), failed: n((b) => b.state === 'failed'), refused: n((b) => b.state === 'refused'), leaks: n((b) => b.leak) }; },
    /* Ends what is over, drops stale proposals, and checks with the client's own records that the address went quiet. */
    tick() {
      const t = now();
      for (const b of q("SELECT * FROM blocks WHERE state='active' AND until<=?").all(t)) tx(() => { set(b.id, { state: b.undone ? 'undone' : 'expired' }); audit.add('motor', 'block_expired', `#${b.incident} ${b.ip}`); });
      for (const b of q("SELECT * FROM blocks WHERE state='proposed' AND created<?").all(t - DAY)) tx(() => { set(b.id, { state: 'lapsed' }); audit.add('motor', 'block_lapsed', `#${b.incident} ${b.ip}`); });
      for (const b of q("SELECT * FROM blocks WHERE state='active' AND drill=0 AND leak IS NULL AND undone IS NULL").all()) {
        const n = q("SELECT count(*) n FROM events WHERE ip=? AND drill=0 AND ts>? AND type IN('login_ok','login_failed','export')").get(b.ip, b.applied + 2 * MIN).n; if (!n) continue;
        tx(() => { set(b.id, { leak: t }); audit.add('motor', 'block_leak', `#${b.incident} ${b.ip} ${n}`); alerts.system(`leak:${b.id}`, 'high', 'Una dirección bloqueada sigue llegando', `${b.ip}, incidente ${b.incident}. Los registros muestran actividad después del bloqueo. Revise que el firewall esté en el camino de ese sistema.`); });
      }
    },
  };
  /* A restart in the middle of an order: nobody knows if it arrived, so say that. */
  for (const b of q("SELECT * FROM blocks WHERE state IN('sending','stopped')").all()) tx(() => { q("UPDATE block_targets SET state='unsure',error='interrupted' WHERE block=? AND state='sending'").run(b.id); set(b.id, { state: 'failed' }); audit.add('motor', 'block_failed', `#${b.incident} ${b.ip} interrupted`); alerts.system(`block:${b.id}`, 'high', 'Un bloqueo quedó interrumpido', `${b.ip}, incidente ${b.incident}. Muralla se reinició mientras enviaba la orden. Revise el firewall.`); });
  engine.blocks = B; return B;
}
