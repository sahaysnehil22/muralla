import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hmac } from './util.mjs';
import { legacy } from './config.mjs';

/* Append-only log. Each row is keyed to the one before it, so an edited or missing row shows. */
export function openAudit({ store, cfg, secrets, now }) {
  mkdirSync(cfg.auditDir, { recursive: true, mode: 0o700 });
  const headFile = join(cfg.auditDir, 'audit.head'), old = legacy(cfg, 'audit.head');
  if (!existsSync(headFile) && old) writeFileSync(headFile, readFileSync(old), { mode: 0o600 });
  const seal = (r) => hmac(secrets.auditKey, JSON.stringify([r.seq, r.ts, r.who, r.action, r.detail, r.prev]));
  let queued = null;
  const flush = () => { if (queued) { const r = queued; queued = null; known = { seq: r.seq, hash: r.hash }; writeFileSync(headFile, `${r.seq} ${r.hash}`, { mode: 0o600 }); } };
  const scar = join(cfg.auditDir, 'broken.json'), scars = () => { try { return JSON.parse(readFileSync(scar, 'utf8')); } catch { return existsSync(scar) ? [{ at: 0, found: null, why: 'mark_unreadable' }] : []; } };
  /* A break is written down the moment it is seen, so later rows can never grow over it and hide it. */
  const mark = (g) => { const l = scars(); if (!l.some((x) => x.at === g.at && x.why === g.why)) { writeFileSync(scar, JSON.stringify([...l, { ...g, seen: now() }]), { mode: 0o600 }); } };
  let known = null; store.undone = () => { queued = null; };
  const A = {
    add(who, action, detail = '') { store.tx(() => {
      const last = store.q('SELECT seq,hash FROM audit ORDER BY seq DESC LIMIT 1').get();
      if (known && store.q('SELECT hash FROM audit WHERE seq=?').get(known.seq)?.hash !== known.hash) mark({ at: (last?.seq || 0) + 1, found: null, why: 'cut_while_running' });
      const r = { seq: (last?.seq || 0) + 1, ts: now(), who: String(who).slice(0, 120), action, detail: String(detail).slice(0, 400), prev: last?.hash || 'start' };
      r.hash = seal(r); store.q('INSERT INTO audit VALUES(?,?,?,?,?,?,?)').run(r.seq, r.ts, r.who, r.action, r.detail, r.prev, r.hash);
      if (!queued) store.later(flush); queued = r;
    }); },
    /* Before this process writes its first row. */
    inspect() { const v = A.verify({ all: true }); for (const g of v.gaps) if (['end_cut', 'head_missing'].includes(g.why)) mark(g); return v; },
    /* Reads the whole chain and lists every break instead of stopping at the first. */
    verify({ all = false } = {}) {
      let prev = 'start', seq = 0, n = 0; const gaps = [];
      for (const r of store.db.prepare('SELECT * FROM audit ORDER BY seq').iterate()) {
        const why = r.seq !== seq + 1 ? 'missing' : r.prev !== prev ? 'relinked' : r.hash !== seal(r) ? 'edited' : null;
        if (why) { gaps.push({ at: seq + 1, found: r.seq, why }); if (!all) return { ok: false, at: seq + 1, rows: n, gaps }; }
        prev = r.hash; seq = r.seq; n++;
      }
      if (seq) {
        const [k, h] = existsSync(headFile) ? readFileSync(headFile, 'utf8').split(' ') : [];
        if (!h || Number(k) > seq || store.db.prepare('SELECT hash FROM audit WHERE seq=?').get(Number(k))?.hash !== h) gaps.push({ at: seq + 1, found: null, why: h ? 'end_cut' : 'head_missing' });
      }
      for (const g of scars()) if (!gaps.some((x) => x.at === g.at && x.why === g.why)) gaps.push(g);
      return gaps.length ? { ok: false, at: gaps[0].at, rows: n, gaps } : { ok: true, rows: n, gaps };
    },
    head: () => store.q('SELECT seq,hash,ts FROM audit ORDER BY seq DESC LIMIT 1').get(),
  };
  return A;
}
