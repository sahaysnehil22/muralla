import { existsSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DAY, HOUR } from './util.mjs';
import { openStore } from './store.mjs';
import { openSecrets } from './secrets.mjs';
import { openAudit } from './audit.mjs';
import { openPolicy } from './policy.mjs';
import { openAlerts } from './alerts.mjs';
import { openEngine } from './engine.mjs';
import { openSources } from './sources.mjs';
import { openUsers } from './users.mjs';
import { openBackups } from './backup.mjs';
import { openEnforcers } from './enforcers.mjs';
import { openBlocks } from './blocks.mjs';
import { openPrivacy, openReports } from './reports.mjs';

/* Builds the whole product without HTTP. The server, the command line and the tests all start here. `now` can be a pretend clock. */
export function openCore(cfg, { now = Date.now, log = () => {}, changed = () => {}, send = null, version = '0', enforcers = null } = {}) {
  const c = { cfg, now, log, changed, send, version };
  c.store = openStore(join(cfg.data, 'muralla.db'), { now, backupTo: cfg.backups });
  c.secrets = openSecrets(cfg); c.audit = openAudit(c);
  const { q, meta } = c.store, empty = !c.audit.head() && !existsSync(join(cfg.auditDir, 'audit.head')), start = c.audit.inspect();
  if (meta('install') === undefined) { meta('install', randomUUID()); meta('installed', now()); }
  if (!empty && (meta('demo') === '1') !== cfg.demo && meta('demo') !== undefined) { c.store.close(); throw new Error(cfg.demo ? 'This data belongs to a real installation. DEMO=1 will not touch it.' : 'This data was made by the demo. Use another DATA_DIR for a real installation.'); }
  if (meta('demo') === undefined) meta('demo', cfg.demo ? 1 : 0); if (meta('auto') === undefined) meta('auto', cfg.demo ? 1 : 0);
  c.policy = openPolicy(c); c.alerts = openAlerts(c); c.engine = openEngine(c); c.enforcers = enforcers || openEnforcers(cfg, now); c.blocks = openBlocks(c); c.sources = openSources(c); c.users = openUsers(c); c.backups = openBackups(c); c.reports = openReports(c); c.privacy = openPrivacy(c);
  if (empty) c.audit.add('sistema', 'first_start', version);
  if (c.store.upgradedFrom) c.audit.add('sistema', 'upgrade', version);
  const sealed = c.users.sealOld(); if (sealed) c.audit.add('sistema', 'totp_sealed', String(sealed));
  /* A fresh database next to old anchors means the history was lost or thrown away. */
  if (empty && cfg.anchorDir && existsSync(join(cfg.anchorDir, 'anchors.jsonl'))) { c.audit.add('sistema', 'history_missing'); c.alerts.system(`history:${meta('install')}`, 'critical', 'Falta la historia de esta instalación', 'La base de datos está vacía, pero hay marcas externas de un registro anterior. Alguien la borró o se perdió. Restaure la última copia.'); }
  if (!start.ok) c.alerts.system(`chain:${start.at}`, 'critical', 'El registro de evidencia fue alterado', `La cadena se rompe en la fila ${start.at}. Trate este servidor como comprometido y siga la guía.`);
  let chain = null, chainAt = 0;
  c.chain = (max = 15000) => { if (!chain || now() - chainAt > max) { chain = c.audit.verify(); chainAt = now(); } return chain; };
  c.clean = () => {
    const t = now();
    q('DELETE FROM sessions WHERE expires<?').run(t); q('DELETE FROM login_fails WHERE ts<?').run(t - DAY); q('DELETE FROM invites WHERE expires<?').run(t); q('DELETE FROM events WHERE ts<?').run(t - cfg.retention * DAY); q('DELETE FROM places WHERE ts<?').run(t - cfg.retention * DAY);
    q("DELETE FROM outbox WHERE state<>'pending' AND created<?").run(t - cfg.retention * DAY);
    const old = q('SELECT id FROM incidents WHERE closed IS NOT NULL AND closed<? AND hold=0').all(t - cfg.evidence * DAY);
    if (old.length) c.store.tx(() => { for (const { id } of old) { q('DELETE FROM block_targets WHERE block IN(SELECT id FROM blocks WHERE incident=?)').run(id); for (const T of ['blocks', 'incident_events', 'signals', 'notes', 'tasks']) q(`DELETE FROM ${T} WHERE incident=?`).run(id); } for (const { id } of old) q('DELETE FROM incidents WHERE id=?').run(id); c.audit.add('motor', 'evidence_expired', old.map((o) => '#' + o.id).join(' ')); });
  };
  c.space = (least = cfg.diskMinMb * 1e6) => { if (!least) return; let free; try { const f = statfsSync(cfg.data); free = f.bavail * f.bsize; } catch { return; } if (free < least) c.alerts.system(`disk:${Math.floor(now() / DAY)}`, 'high', 'Queda poco espacio en el servidor', `Quedan ${Math.round(free / 1e6)} MB. Si se llena, Muralla deja de recibir datos.`); };
  let busy = false, hour = 0;
  /* The heartbeat. Everything that depends on time passes through here. */
  c.tick = async () => {
    if (busy) return 0; busy = true;
    try {
      c.sources.watch(); c.blocks.tick(); c.alerts.escalate(); const n = await c.alerts.deliver();
      if (now() - hour >= HOUR) { hour = now(); c.clean(); c.space(); const v = c.chain(0); if (!v.ok) c.alerts.system(`chain:${v.at}`, 'critical', 'El registro de evidencia fue alterado', `La cadena se rompe en la fila ${v.at}. Trate este servidor como comprometido y siga la guía.`); if (c.backups.due()) { if (c.backups.run().ok) c.backups.test(); } await c.backups.anchor(); }
      return n;
    } finally { busy = false; }
  };
  c.close = () => { c.engine.stopTimers(); c.store.close(); };
  return c;
}
