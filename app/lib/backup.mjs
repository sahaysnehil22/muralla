import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DAY, HOUR, sha } from './util.mjs';
import { post } from './net.mjs';
import { openStore } from './store.mjs';
import { openAudit } from './audit.mjs';

const MAGIC = Buffer.from('MURALLA2');
/* One file: magic, nonce, tag, then the encrypted database and log head. It is useless without backup.key. */
export function pack(key, dbBytes, info) { const head = Buffer.from(JSON.stringify({ ...info, sha256: sha(dbBytes) })), n = Buffer.alloc(4); n.writeUInt32BE(head.length); const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv); c.setAAD(MAGIC); const body = Buffer.concat([c.update(Buffer.concat([n, head, dbBytes])), c.final()]); return Buffer.concat([MAGIC, iv, c.getAuthTag(), body]); }
export function unpack(key, file) {
  const b = readFileSync(file); if (!b.subarray(0, 8).equals(MAGIC)) throw new Error('This is not a Muralla backup.');
  let p; try { const c = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), b.subarray(8, 20)); c.setAAD(MAGIC); c.setAuthTag(b.subarray(20, 36)); p = Buffer.concat([c.update(b.subarray(36)), c.final()]); } catch { throw new Error('The backup is damaged or the key is not the right one.'); }
  const n = p.readUInt32BE(0), info = JSON.parse(p.subarray(4, 4 + n)), db = p.subarray(4 + n); if (sha(db) !== info.sha256) throw new Error('The backup does not match its own fingerprint.'); return { info, db };
}
export function restoreTo(cfg, secrets, file, { force = false, now = Date.now() } = {}) {
  const { info, db } = unpack(secrets.backupKey, file), to = join(cfg.data, 'muralla.db');
  if (existsSync(to) && !force) throw new Error('There is already data here. Add --force to move it aside first.');
  mkdirSync(cfg.data, { recursive: true, mode: 0o700 }); mkdirSync(cfg.auditDir, { recursive: true, mode: 0o700 });
  let aside = null; if (existsSync(to)) { aside = `${to}.before-restore-${now}`; for (const x of ['', '-wal', '-shm']) if (existsSync(to + x)) renameSync(to + x, aside + x); }
  writeFileSync(to + '.new', db, { mode: 0o600 }); renameSync(to + '.new', to); writeFileSync(join(cfg.auditDir, 'audit.head'), info.head, { mode: 0o600 });
  const scar = join(cfg.auditDir, 'broken.json'); if (existsSync(scar)) renameSync(scar, `${scar}.before-restore-${now}`);
  return { info, aside };
}

export function openBackups({ store, cfg, secrets, audit, alerts, now, log, version }) {
  const { q, meta } = store, list = () => (existsSync(cfg.backups) ? readdirSync(cfg.backups).filter((f) => f.endsWith('.mbk')).sort() : []);
  const trouble = (what, e) => { const m = String(e.message || e).slice(0, 160); log('error', what, { err: m }); meta('backupError', JSON.stringify({ at: now(), what, m })); audit.add('motor', what, m); alerts.system(`${what}:${Math.floor(now() / DAY)}`, 'high', what === 'restore_test_failed' ? 'La prueba de restauración falló' : 'La copia de seguridad falló', `${m}. Sin una copia que se pueda restaurar, un ataque a este servidor borraría la evidencia.`); return { ok: false, error: m }; };
  const anchorFile = cfg.anchorDir ? join(cfg.anchorDir, 'anchors.jsonl') : null;
  const B = {
    list,
    run() {
      let tmp; try {
        mkdirSync(cfg.backups, { recursive: true, mode: 0o700 }); tmp = mkdtempSync(join(cfg.backups, '.work-'));
        const raw = join(tmp, 'x.db'); store.db.prepare('VACUUM INTO ?').run(raw); const h = audit.head();
        const bytes = pack(secrets.backupKey, readFileSync(raw), { made: now(), version, org: cfg.org, head: `${h.seq} ${h.hash}`, rows: { audit: h.seq, incidents: q('SELECT count(*) n FROM incidents').get().n, events: q('SELECT count(*) n FROM events').get().n } });
        const name = new Date(now()).toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.mbk', f = join(cfg.backups, name); writeFileSync(join(tmp, name), bytes, { mode: 0o600 }); renameSync(join(tmp, name), f);
        for (const x of list().slice(0, -cfg.backupKeep)) unlinkSync(join(cfg.backups, x));
        let offsite = null; if (cfg.offsite) { if (!existsSync(cfg.offsite)) throw new Error('BACKUP_OFFSITE_DIR is not there'); copyFileSync(f, join(cfg.offsite, name + '.part')); renameSync(join(cfg.offsite, name + '.part'), join(cfg.offsite, name)); offsite = true; meta('offsiteAt', now()); }
        meta('backupAt', now()); meta('backupBytes', bytes.length); meta('backupError', ''); audit.add('motor', 'backup', name + (offsite ? ' offsite' : '')); log('info', 'backup written', { file: name, bytes: bytes.length, offsite: !!offsite }); return { ok: true, file: f, name };
      } catch (e) { return trouble('backup_failed', e); } finally { if (tmp) rmSync(tmp, { recursive: true, force: true }); }
    },
    /* Opens the newest copy as a stranger would: decrypt, check the database, check the log, compare the counts. */
    test(file = list().length ? join(cfg.backups, list().at(-1)) : null) {
      let dir, s; try {
        if (!file) throw new Error('There is no backup yet'); dir = mkdtempSync(join(tmpdir(), 'muralla-restore-')); const t = { ...cfg, data: dir, auditDir: join(dir, 'audit') }, { info } = restoreTo(t, secrets, file);
        s = openStore(join(dir, 'muralla.db')); const ok = s.db.prepare('PRAGMA integrity_check').get().integrity_check; if (ok !== 'ok') throw new Error('integrity: ' + ok);
        const c = openAudit({ store: s, cfg: t, secrets, now }).verify(); if (!c.ok) throw new Error('log broken at row ' + c.at);
        for (const k of ['incidents', 'events']) if (s.db.prepare(`SELECT count(*) n FROM ${k}`).get().n !== info.rows[k]) throw new Error('counts differ: ' + k);
        meta('restoreAt', now()); meta('restoreOk', 1); audit.add('motor', 'restore_test', file.split('/').pop()); return { ok: true, rows: info.rows };
      } catch (e) { meta('restoreAt', now()); meta('restoreOk', 0); return trouble('restore_test_failed', e); } finally { try { s?.close(); } catch { /* closed */ } if (dir) rmSync(dir, { recursive: true, force: true }); }
    },
    /* A signed note of where the log ends, kept somewhere else. Losing or rewriting this server no longer goes unnoticed. */
    async anchor() {
      const h = audit.head(); if (!h || (!anchorFile && !cfg.anchorHook) || meta('anchored') === h.hash) return null;
      const note = { install: meta('install'), org: cfg.org, seq: h.seq, hash: h.hash, at: now() }, line = JSON.stringify({ ...note, sig: secrets.sign(JSON.stringify(note)) }); let done = 0, err = null;
      if (anchorFile) try { mkdirSync(cfg.anchorDir, { recursive: true, mode: 0o700 }); appendFileSync(anchorFile, line + '\n', { mode: 0o600 }); done++; } catch (e) { err = e; }
      if (cfg.anchorHook) try { await post(cfg.anchorHook, line, { 'content-type': 'application/json' }, { allow: cfg.allowHosts }); done++; } catch (e) { err = e; }
      if (err) alerts.system(`anchor:${Math.floor(now() / DAY)}`, 'high', 'No se pudo guardar la marca externa del registro', `${String(err.message).slice(0, 120)}.`); if (done) { meta('anchored', h.hash); meta('anchorAt', now()); } return done;
    },
    anchors() {
      if (!anchorFile) return { set: !!cfg.anchorHook, ok: null, n: 0, bad: [] }; if (!existsSync(anchorFile)) return { set: true, ok: null, n: 0, bad: [] };
      const bad = []; let n = 0; const mine = meta('install');
      for (const l of readFileSync(anchorFile, 'utf8').split('\n').filter(Boolean)) { n++; let a; try { a = JSON.parse(l); } catch { bad.push({ line: n, why: 'unreadable' }); continue; } const { sig, ...note } = a; if (!secrets.check(JSON.stringify(note), sig)) bad.push({ line: n, why: 'signature' }); else if (a.install !== mine) bad.push({ line: n, seq: a.seq, why: 'other_install' }); else if (store.db.prepare('SELECT hash FROM audit WHERE seq=?').get(a.seq)?.hash !== a.hash) bad.push({ line: n, seq: a.seq, why: 'row_missing_or_changed' }); }
      return { set: true, ok: !bad.length, n, bad: bad.slice(0, 20) };
    },
    status() { const e = meta('backupError'); return { at: Number(meta('backupAt') || 0) || null, bytes: Number(meta('backupBytes') || 0), count: list().length, offsite: cfg.offsite ? Number(meta('offsiteAt') || 0) || 0 : null, restoreAt: Number(meta('restoreAt') || 0) || null, restoreOk: meta('restoreOk') === '1', error: e ? JSON.parse(e) : null, anchorAt: Number(meta('anchorAt') || 0) || null }; },
    due: () => now() - Number(meta('backupAt') || 0) > DAY - HOUR / 2 && now() - (meta('backupError') ? JSON.parse(meta('backupError')).at : 0) > HOUR,
  };
  return B;
}
