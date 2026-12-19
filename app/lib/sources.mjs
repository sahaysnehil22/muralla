import { randomBytes } from 'node:crypto';
import { DAY, Http, MIN, int, same, sha, str } from './util.mjs';
import { KINDS } from './connectors.mjs';

/* One identity per system that sends data. A leaked token speaks for one source, and only for the systems listed on it. */
export function openSources({ store, audit, alerts, now, changed }) {
  const { q } = store, make = (id) => `mur_${id}_${randomBytes(32).toString('base64url')}`;
  const S = {
    add(who, b) {
      const name = str(b.name, 60), kind = b.kind; if (!name || name.length < 2 || !Object.hasOwn(KINDS, kind)) throw new Http(400, 'bad_source');
      if (q('SELECT 1 x FROM sources WHERE name=?').get(name)) throw new Http(409, 'exists'); if (q('SELECT count(*) n FROM sources WHERE revoked IS NULL').get().n >= 100) throw new Http(409, 'too_many');
      const systems = (Array.isArray(b.systems) ? b.systems : String(b.systems || '').split(',')).map((s) => str(s, 60)).filter(Boolean).slice(0, 300), days = int(b.days, 1, 730, 365), quiet = b.quiet === undefined || b.quiet === '' ? KINDS[kind].quiet : int(b.quiet, 0, 43200, KINDS[kind].quiet);
      return store.tx(() => { const id = Number(q('INSERT INTO sources(name,kind,token,systems,created,expires,quiet) VALUES(?,?,?,?,?,?,?)').run(name, kind, 'x', systems.length ? JSON.stringify(systems) : null, now(), now() + days * DAY, quiet).lastInsertRowid), token = make(id); q('UPDATE sources SET token=? WHERE id=?').run(sha(token), id); audit.add(who, 'source_add', `${name} ${kind}`); changed(); return { id, token }; });
    },
    rotate(who, id) { const s = S.one(id), token = make(id); store.tx(() => { q('UPDATE sources SET token2=token,token2_until=?,token=?,expires=?,warned=0 WHERE id=?').run(now() + DAY, sha(token), now() + 365 * DAY, id); audit.add(who, 'source_rotate', s.name); }); return { id, token }; },
    revoke(who, id) { const s = S.one(id); store.tx(() => { q('UPDATE sources SET revoked=?,token2=NULL,silent=NULL WHERE id=?').run(now(), id); q('UPDATE gaps SET until=? WHERE source=? AND until IS NULL').run(now(), id); audit.add(who, 'source_revoke', s.name); }); changed(); },
    one(id) { const s = q('SELECT * FROM sources WHERE id=? AND revoked IS NULL').get(id); if (!s) throw new Http(404, 'not_found'); return s; },
    /* Looks the row up by the id inside the token, then compares in constant time. */
    auth(header) {
      const t = String(header || '').startsWith('Bearer ') ? header.slice(7).trim() : '', m = t.match(/^mur_(\d{1,9})_[\w-]{43}$/), s = m && q('SELECT * FROM sources WHERE id=?').get(Number(m[1])), h = sha(t);
      const a = same(h, s?.token || 'x'), b = same(h, s?.token2 || 'y') && s?.token2_until > now();
      if (!s || !(a || b) || s.revoked) throw new Http(401, 'bad_token'); if (s.expires < now()) throw new Http(401, 'token_expired'); return s;
    },
    allow(s, rows) { if (!s.systems) return; const ok = new Set(JSON.parse(s.systems)); for (const e of rows) if (!ok.has(str(e.system, 60))) throw new Http(403, 'system_not_allowed'); },
    heard(s, n) {
      q('UPDATE sources SET last=?,events=events+? WHERE id=?').run(now(), n, s.id);
      if (s.silent) { q('UPDATE sources SET silent=NULL WHERE id=?').run(s.id); q('UPDATE gaps SET until=? WHERE source=? AND until IS NULL').run(now(), s.id); audit.add('motor', 'source_back', s.name); alerts.system(`back:${s.id}:${s.silent}`, 'medium', `${s.name} volvió a enviar datos`, `La conexión ${s.name} volvió tras ${Math.round((now() - s.silent) / MIN)} minutos en silencio. Revise qué pasó en ese tiempo: Muralla no lo vio.`); }
    },
    watch() {
      for (const s of q('SELECT * FROM sources WHERE revoked IS NULL').all()) {
        const last = s.last || s.created;
        if (s.quiet && !s.silent && now() - last > s.quiet * MIN) store.tx(() => { q('UPDATE sources SET silent=? WHERE id=?').run(last, s.id); q('INSERT INTO gaps VALUES(?,?,NULL)').run(s.id, last); audit.add('motor', 'source_silent', s.name); alerts.system(`silent:${s.id}:${last}`, 'high', `${s.name} dejó de enviar datos`, `No llega nada de ${s.name} hace ${Math.round((now() - last) / MIN)} minutos. Mientras siga así, Muralla no ve lo que pasa allí.`); changed(); });
        const left = Math.ceil((s.expires - now()) / DAY); if (!s.warned && left <= 14) store.tx(() => { q('UPDATE sources SET warned=1 WHERE id=?').run(s.id); alerts.system(`expiry:${s.id}:${s.expires}`, 'medium', `La clave de ${s.name} vence pronto`, `La clave de la conexión ${s.name} vence en ${Math.max(0, left)} días. Renuévela en Ajustes.`); });
      }
    },
    list: () => q('SELECT id,name,kind,systems,created,expires,quiet,last,silent,events FROM sources WHERE revoked IS NULL ORDER BY id').all().map((s) => ({ ...s, systems: s.systems ? JSON.parse(s.systems) : null })),
    /* Share of the period in which each source was heard. */
    uptime(since) { return q('SELECT id,name,created FROM sources WHERE revoked IS NULL').all().map((s) => { const from = Math.max(since, s.created), all = Math.max(1, now() - from); let off = 0; for (const g of q('SELECT * FROM gaps WHERE source=?').all(s.id)) off += Math.max(0, Math.min(g.until || now(), now()) - Math.max(g.since, from)); return { name: s.name, up: Math.max(0, 1 - off / all) }; }); },
  };
  return S;
}
