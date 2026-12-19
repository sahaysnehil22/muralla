import { DAY, HOUR, MIN } from './util.mjs';

/* Severity, MITRE ATT&CK tactic and technique, and whether suspending the account helps. */
export const RULES = {
  takeover: { sev: 'high', mitre: [['TA0006', 'T1110'], ['TA0001', 'T1078']], suspend: true, auto: true },
  guess: { sev: 'high', mitre: [['TA0006', 'T1110'], ['TA0001', 'T1078']], suspend: true, auto: true },
  spray: { sev: 'medium', mitre: [['TA0006', 'T1110.003']] },
  export: { sev: 'high', mitre: [['TA0009', 'T1213'], ['TA0010', 'T1567']], suspend: true, auto: true },
  volume: { sev: 'high', mitre: [['TA0009', 'T1213'], ['TA0010', 'T1567']], suspend: true, auto: true },
  trickle: { sev: 'high', mitre: [['TA0009', 'T1213'], ['TA0010', 'T1030']], suspend: true },
  ransom: { sev: 'critical', mitre: [['TA0040', 'T1486']] },
  wipe: { sev: 'critical', mitre: [['TA0040', 'T1485']] },
  dormant: { sev: 'medium', mitre: [['TA0001', 'T1078']], suspend: true },
  supplier: { sev: 'medium', mitre: [['TA0001', 'T1199']], suspend: true },
  place: { sev: 'medium', mitre: [['TA0001', 'T1078']], suspend: true },
  travel: { sev: 'high', mitre: [['TA0001', 'T1078']], suspend: true },
  privilege: { sev: 'high', mitre: [['TA0003', 'T1098']], suspend: true },
  admin_new: { sev: 'high', mitre: [['TA0003', 'T1136']] },
  mfa_off: { sev: 'high', mitre: [['TA0006', 'T1556.006']], suspend: true },
  backup_del: { sev: 'critical', mitre: [['TA0040', 'T1490']] },
  backup_fail: { sev: 'medium', mitre: [] },
  mail_rule: { sev: 'high', mitre: [['TA0009', 'T1114.003']], suspend: true },
  critical: { sev: 'high', mitre: [] },
};
export const TYPES = ['login_failed', 'login_ok', 'export', 'file_changed', 'file_renamed', 'file_deleted', 'alert', 'web_attack', 'privilege_granted', 'admin_created', 'mfa_disabled', 'backup_deleted', 'backup_failed', 'backup_ok', 'mail_forward'];

const km = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(x))); };

/* Returns every rule an event meets, each with the reason: what was counted, over how long, and the limit. */
export function evaluate(e, { q, t, tz }) {
  const d = e.drill ? 1 : 0, hits = [], add = (rule, value, limit, window, more = {}) => hits.push({ rule, why: { value, limit, window, ...more } });
  const count = (type, since) => q('SELECT count(*) n FROM events WHERE actor=? AND type=? AND ts BETWEEN ? AND ? AND drill=?').get(e.actor, type, since, e.ts, d).n;
  const acc = e.actor && !d ? q('SELECT * FROM accounts WHERE actor=?').get(e.actor) : null;
  if (e.type === 'login_failed' && e.ip) {
    const n = q('SELECT count(DISTINCT actor) n FROM events WHERE ip=? AND type=? AND ts BETWEEN ? AND ? AND drill=?').get(e.ip, 'login_failed', e.ts - 30 * MIN, e.ts, d).n;
    if (n >= t.sprayAccounts) add('spray', n, t.sprayAccounts, 30 * MIN);
  }
  if (e.type === 'login_ok' && e.actor) {
    const near = count('login_failed', e.ts - t.failsMin * MIN);
    if (near >= t.fails) add('takeover', near, t.fails, t.failsMin * MIN);
    else { const day = count('login_failed', e.ts - DAY); if (day >= t.failsDay) add('guess', day, t.failsDay, DAY); }
    if (acc) {
      const idle = acc.last ? Math.floor((e.ts - acc.last) / DAY) : 0;
      if (idle >= t.dormantDays) add('dormant', idle, t.dormantDays, null);
      if (acc.oks >= 5) {
        const knows = (k, v) => !!q('SELECT 1 x FROM places WHERE actor=? AND kind=? AND v=?').get(e.actor, k, v), any = (k) => !!q('SELECT 1 x FROM places WHERE actor=? AND kind=? LIMIT 1').get(e.actor, k);
        const fresh = ['country', 'asn', 'device'].filter((k) => e[k] && any(k) && !knows(k, e[k])), newIp = e.ip && any('ip') && !knows('ip', e.ip);
        if (fresh.includes('country') || (newIp && fresh.length)) add('place', fresh.map((k) => `${k}=${e[k]}`).join(', '), null, null);
      }
      if (Number.isFinite(e.lat) && Number.isFinite(e.lon) && acc.geo_ts && e.ts > acc.geo_ts) { const far = km(acc.lat, acc.lon, e.lat, e.lon), speed = far / Math.max((e.ts - acc.geo_ts) / HOUR, 1 / 60); if (far > 300 && speed > 900) add('travel', Math.round(speed), 900, null, { km: Math.round(far) }); }
    }
  }
  if (acc?.kind === 'supplier' && ['login_ok', 'export'].includes(e.type)) { const h = new Date(e.ts + tz * MIN).getUTCHours(); if (h < t.workFrom || h >= t.workTo) add('supplier', `${h}:00`, `${t.workFrom}:00-${t.workTo}:00`, null); }
  if (e.type === 'export' && e.n > 0) {
    if (e.n >= t.export) add('export', e.n, t.export, null);
    else if (e.actor) {
      const sum = (w) => q("SELECT coalesce(sum(n),0) n FROM events WHERE actor=? AND type='export' AND ts BETWEEN ? AND ? AND drill=?").get(e.actor, e.ts - w, e.ts, d).n;
      const h = sum(HOUR), day = h >= t.exportHour ? 0 : sum(DAY);
      if (h >= t.exportHour) add('volume', h, t.exportHour, HOUR); else if (day >= t.exportDay) add('volume', day, t.exportDay, DAY);
      const floor = Math.ceil((t.export * t.nearPercent) / 100);
      if (e.n >= floor) { const k = q("SELECT count(*) n FROM events WHERE actor=? AND type='export' AND n>=? AND n<? AND ts BETWEEN ? AND ? AND drill=?").get(e.actor, floor, t.export, e.ts - DAY, e.ts, d).n; if (k >= t.nearCount) add('trickle', k, t.nearCount, DAY, { floor, ceiling: t.export }); }
    }
  }
  if (/^file_/.test(e.type)) {
    const files = (types, w) => q(`SELECT count(*) n FROM events WHERE asset=? AND type IN(${types}) AND ts BETWEEN ? AND ? AND drill=?`).get(e.asset, e.ts - w, e.ts, d).n, all = "'file_changed','file_renamed','file_deleted'";
    if (e.type !== 'file_changed') { const n = files("'file_renamed','file_deleted'", 5 * MIN); if (n >= t.wipe) add('wipe', n, t.wipe, 5 * MIN); }
    const m = files(all, MIN); if (m >= t.files) add('ransom', m, t.files, MIN); else { const h = files(all, HOUR); if (h >= t.filesHour) add('ransom', h, t.filesHour, HOUR); }
  }
  const direct = { privilege_granted: 'privilege', admin_created: 'admin_new', mfa_disabled: 'mfa_off', backup_deleted: 'backup_del', backup_failed: 'backup_fail', mail_forward: 'mail_rule' }[e.type];
  if (direct) add(direct, 1, 1, null);
  // The same alert weighs more on a critical system and less on a minor one.
  if (['alert', 'web_attack'].includes(e.type) || !hits.length) { const lv = Math.min(16, e.level + ((e.crit ?? 2) - 2) * 2); if (e.level > 0 && lv >= t.level && !hits.length) add('critical', lv, t.level, null, { level: e.level, crit: e.crit ?? 2 }); }
  return hits;
}
/* What is normal for an account is learned after judging it, never before. */
export function learn(e, { q }) {
  if (!e.actor || e.drill || !['login_ok', 'export'].includes(e.type)) return;
  const geo = Number.isFinite(e.lat) && Number.isFinite(e.lon) && e.type === 'login_ok';
  q(`INSERT INTO accounts(actor,first,last,oks) VALUES(?,?,?,?) ON CONFLICT(actor) DO UPDATE SET last=max(coalesce(last,0),excluded.last),first=coalesce(first,excluded.first),oks=oks+excluded.oks`).run(e.actor, e.ts, e.ts, e.type === 'login_ok' ? 1 : 0);
  if (geo) q('UPDATE accounts SET lat=?,lon=?,geo_ts=? WHERE actor=?').run(e.lat, e.lon, e.ts, e.actor);
  if (e.type === 'login_ok') for (const k of ['ip', 'country', 'asn', 'device']) if (e[k]) q('INSERT INTO places VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET ts=excluded.ts').run(e.actor, k, e[k], e.ts);
}
