// Operator commands. Run on the server, as the same user that runs Muralla, with the same settings file.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from './lib/config.mjs';
import { openCore } from './lib/core.mjs';
import { openSecrets } from './lib/secrets.mjs';
import { restoreTo, unpack } from './lib/backup.mjs';

const here = dirname(fileURLToPath(import.meta.url)), { version } = JSON.parse(readFileSync(join(here, 'version.json'), 'utf8')), [cmd, ...rest] = process.argv.slice(2), has = (f) => rest.includes(f), args = rest.filter((a) => !a.startsWith('--'));
const HELP = `Muralla ${version}. node cli.mjs <command>

  status                      backups, log, sources and alerts at a glance
  backup                      write an encrypted backup now and test that it restores
  restore <file> [--force]    put a backup in place (stop Muralla first)
  inspect <file>              show what a backup holds without restoring it
  verify                      check the whole evidence log and the external marks
  anchor                      write an external mark of the log now
  source-add <name> <kind>    new connection; prints its token once (kinds: api wazuh m365 google crowdsec waf syslog nuclei)
  source-rotate <id>          new token; the old one works for one more day
  source-revoke <id>          turn a connection off now
  admin-recover <email>       one-use link to set a new password; also removes the second factor
  rotate-key                  new encryption key for stored secrets (stop Muralla first)
  evidence <file>             signed export of incidents and log
  version                     version and schema`;
const die = (m) => { console.error(m); process.exit(1); };
if (!cmd || cmd === 'help' || cmd === '--help') { console.log(HELP); process.exit(0); }
const { cfg, bad } = readConfig(process.env, here); if (bad.length) die(bad.join('\n'));
const when = (t) => (t ? new Date(t).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : 'never'), who = 'consola-servidor';
if (cmd === 'restore' || cmd === 'inspect') {
  if (!args[0]) die('Which file?'); if (!existsSync(join(cfg.secrets, 'backup.key'))) die(`backup.key is not in ${cfg.secrets}. Put back the copy of the secrets folder first.`);
  const secrets = openSecrets(cfg); try {
    if (cmd === 'inspect') { const { info } = unpack(secrets.backupKey, args[0]); console.log(`Made ${when(info.made)} by version ${info.version}. Rows: ${JSON.stringify(info.rows)}`); }
    else { const r = restoreTo(cfg, secrets, args[0], { force: has('--force') }); const c = openCore(cfg, { version }); const v = c.audit.verify(); c.audit.add(who, 'restored', when(r.info.made)); c.close(); console.log(`Restored the backup of ${when(r.info.made)}. Log: ${v.ok ? 'whole' : 'BROKEN at row ' + v.at}.${r.aside ? `\nThe previous data is at ${r.aside}` : ''}`); if (!v.ok) process.exit(1); }
  } catch (e) { die(e.message); } process.exit(0);
}
if (!existsSync(join(cfg.data, 'muralla.db'))) die(`There is no Muralla data in ${cfg.data}. Check DATA_DIR.`);
let c; try { c = openCore(cfg, { version }); } catch (e) { die(e.message); }
const run = {
  status() { const b = c.backups.status(), v = c.audit.verify(), m = c.reports.pilot(7); console.log([`Version ${version}, schema ${c.store.q('PRAGMA user_version').get().user_version}`, `Log: ${v.ok ? `whole, ${v.rows} rows` : `BROKEN at row ${v.at}`}`, `Backup: ${when(b.at)}, ${b.count} kept${b.offsite === null ? ', no offsite copy set' : `, offsite ${when(b.offsite)}`}`, `Restore test: ${when(b.restoreAt)} ${b.restoreAt ? (b.restoreOk ? 'good' : 'FAILED') : ''}`, `Alerts in 7 days: ${m.alerts.sent} sent, ${m.alerts.pending} waiting, ${m.alerts.failed} lost`, ...c.sources.list().map((s) => `Source ${s.id} ${s.name} (${s.kind}): last heard ${when(s.last)}${s.silent ? ' SILENT' : ''}`)].join('\n')); },
  backup() { const r = c.backups.run(); if (!r.ok) die(r.error); const t = c.backups.test(r.file); if (!t.ok) die('Written, but it does not restore: ' + t.error); console.log(`${r.file}\nRestore test passed: ${JSON.stringify(t.rows)}`); },
  verify() { const v = c.audit.verify({ all: true }), a = c.backups.anchors(); console.log(v.ok ? `Log whole: ${v.rows} rows.` : `Log BROKEN: ${JSON.stringify(v.gaps)}`); console.log(a.set ? `External marks: ${a.n}, ${a.ok === null ? 'none to check yet' : a.ok ? 'all match' : 'PROBLEMS ' + JSON.stringify(a.bad)}` : 'External marks are not set up (AUDIT_ANCHOR_DIR).'); if (!v.ok || a.ok === false) process.exitCode = 1; },
  async anchor() { console.log((await c.backups.anchor()) ? 'Mark written.' : 'Nothing new to mark, or AUDIT_ANCHOR_DIR is not set.'); },
  'source-add'() { if (args.length < 2) die('source-add <name> <kind>'); console.log(`Token, shown once:\n${c.sources.add(who, { name: args[0], kind: args[1] }).token}`); },
  'source-rotate'() { console.log(`New token, shown once:\n${c.sources.rotate(who, Number(args[0])).token}`); },
  'source-revoke'() { c.sources.revoke(who, Number(args[0])); console.log('Revoked.'); },
  'admin-recover'() { const u = c.store.q('SELECT * FROM users WHERE email=?').get(String(args[0] || '').toLowerCase()); if (!u) die('No such person.'); c.store.tx(() => { c.store.q("UPDATE users SET disabled=0,role='admin',totp=NULL,totp_on=0,totp_step=0 WHERE id=?").run(u.id); c.store.q('DELETE FROM recovery WHERE user=?').run(u.id); c.store.q('DELETE FROM sessions WHERE user=?').run(u.id); c.audit.add(who, 'admin_recover', u.email); c.alerts.system(`recover:${u.id}:${Date.now()}`, 'high', 'Acceso de administrador recuperado desde el servidor', `Alguien con acceso al servidor recuperó la cuenta ${u.email}.`); }); const r = c.users.reset(who, u.id); console.log(`Open within 2 hours:\n${cfg.url || `http://${cfg.host}:${cfg.port}`}/#clave-${r.token}`); },
  'rotate-key'() { console.log(`${c.secrets.rotate(c.store)} secrets encrypted again with key ${c.secrets.keyName()}.`); c.audit.add(who, 'key_rotate', c.secrets.keyName()); },
  evidence() { if (!args[0]) die('Which file?'); writeFileSync(args[0], c.reports.evidence(), { mode: 0o600 }); c.audit.add(who, 'evidence_export'); console.log('Written.'); },
  version() { console.log(`Muralla ${version}, schema ${c.store.q('PRAGMA user_version').get().user_version}, Node ${process.versions.node}`); },
};
if (!Object.hasOwn(run, cmd)) { c.close(); die(HELP); }
try { await run[cmd](); } catch (e) { console.error(e.message); process.exitCode = 1; } finally { c.close(); }
