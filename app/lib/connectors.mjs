import { isIP } from 'node:net';
import { DAY, Http, int, str } from './util.mjs';
import { TYPES } from './rules.mjs';

const ip = (v) => { const s = str(v, 60)?.replace(/^\[|\](:\d+)?$/g, '').replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1'); return s && isIP(s) ? s : null; };
const when = (v, now) => { const t = typeof v === 'number' ? (v < 1e11 ? v * 1000 : v) : Date.parse(v); return Number.isFinite(t) && t > now - 400 * DAY ? Math.min(t, now) : now; };
const geo = (v, m) => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) && Math.abs(n) <= m ? n : undefined; };

const native = (e, now) => {
  if (!TYPES.includes(e.type)) throw new Http(400, 'bad_type');
  if (!str(e.system, 60)) throw new Http(400, 'bad_system');
  return { ts: when(e.time, now), system: e.system, type: e.type, level: int(e.level, 0, 16, 3), actor: str(e.account), ip: ip(e.ip), n: int(e.count, 0, 1e9, 0), text: str(e.text, 240), country: str(e.country, 2)?.toUpperCase(), asn: str(e.asn, 20), device: str(e.device, 80), lat: geo(e.lat, 90), lon: geo(e.lon, 180), ext: str(e.id, 100) };
};
const wazuh = (a, now) => {
  if (!a.rule || typeof a.rule !== 'object') throw new Http(400, 'not_wazuh');
  const g = Array.isArray(a.rule.groups) ? a.rule.groups.map(String) : [], d = a.data && typeof a.data === 'object' ? a.data : {}, has = (...x) => x.some((k) => g.includes(k)), ev = a.syscheck?.event;
  const type = has('authentication_failed', 'authentication_failures') ? 'login_failed' : has('authentication_success') ? 'login_ok' : has('syscheck') ? (ev === 'deleted' ? 'file_deleted' : 'file_changed') : has('web', 'attack') ? 'web_attack' : 'alert';
  return { ts: when(a.timestamp, now), system: a.agent?.name || a.location || 'Wazuh', type, level: int(a.rule.level, 0, 16, 0), actor: str(d.dstuser || d.srcuser || d.win?.eventdata?.targetUserName), ip: ip(d.srcip || d.win?.eventdata?.ipAddress), n: 0, text: str(a.rule.description, 240), country: null, ext: str(a.id, 100) };
};
/* Microsoft 365 unified audit log records, as the Office 365 Management Activity API returns them. */
const m365 = (r, now) => {
  const op = str(r.Operation, 120) || '', who = str(r.UserId), o = { ts: when(r.CreationTime ? (/Z$/.test(r.CreationTime) ? r.CreationTime : r.CreationTime + 'Z') : null, now), system: 'Microsoft 365 ' + (str(r.Workload, 40) || ''), actor: who, ip: ip(r.ClientIP || r.ActorIpAddress || r.ClientIPAddress), n: 0, level: 3, text: op, ext: str(r.Id, 100) };
  const pars = JSON.stringify(r.Parameters || r.ModifiedProperties || r.ExtendedProperties || []);
  if (op === 'UserLoggedIn') return { ...o, type: 'login_ok' };
  if (op === 'UserLoginFailed') return { ...o, type: 'login_failed' };
  if (/^(New|Set|Update)-?InboxRule/i.test(op) && /Forward|Redirect/i.test(pars)) return { ...o, type: 'mail_forward' };
  if (/^Set-Mailbox$/i.test(op) && /ForwardingSmtpAddress|ForwardingAddress/i.test(pars)) return { ...o, type: 'mail_forward' };
  if (/^Add member to role/i.test(op)) return { ...o, type: 'privilege_granted' };
  if (/Disable Strong Authentication|deleted security info/i.test(op)) return { ...o, type: 'mfa_disabled' };
  if (/^(FileDeleted|FileRecycled)$/.test(op)) return { ...o, type: 'file_deleted' };
  if (/^FileRenamed$/.test(op)) return { ...o, type: 'file_renamed' };
  return { ...o, type: 'alert', level: 0 };
};
/* Google Workspace Admin SDK, Reports API activities. One record can hold several events. */
const google = (r, now) => {
  const list = Array.isArray(r.events) ? r.events : [], app = str(r.id?.applicationName, 40) || '';
  const K = { login_success: 'login_ok', login_failure: 'login_failed', '2sv_disable': 'mfa_disabled', email_forwarding_out_of_domain: 'mail_forward', GRANT_ADMIN_PRIVILEGE: 'privilege_granted', ASSIGN_ROLE: 'privilege_granted', GRANT_DELEGATED_ADMIN_PRIVILEGES: 'privilege_granted', TURN_OFF_2_STEP_VERIFICATION: 'mfa_disabled' };
  return list.slice(0, 50).map((e, i) => ({ ts: when(r.id?.time, now), system: 'Google Workspace ' + app, type: K[e?.name] || 'alert', level: K[e?.name] ? 3 : 0, actor: str(r.actor?.email), ip: ip(r.ipAddress), n: 0, text: str(e?.name, 120), ext: r.id?.uniqueQualifier ? `${str(r.id.uniqueQualifier, 60)}:${str(r.id.time, 40)}:${i}` : null }));
};
const crowdsec = (a, now) => { if (!a.scenario) throw new Http(400, 'not_crowdsec'); const s = a.source || {}; return { ts: when(a.start_at || a.created_at, now), system: str(a.machine_id, 60) || 'CrowdSec', type: 'web_attack', level: 6, actor: null, ip: ip(s.ip || s.value), n: int(a.events_count, 0, 1e9, 0), text: str(a.scenario, 240), country: str(s.cn, 2), asn: str(s.as_number, 20), ext: str(a.uuid || a.id, 100) }; };
/* ModSecurity 3 or Coraza, JSON audit log. */
const waf = (a, now) => { const x = a.transaction; if (!x || typeof x !== 'object') throw new Http(400, 'not_waf'); const m = [].concat(x.messages || a.messages || []), sev = Math.min(...m.map((k) => int(k?.details?.severity ?? k?.data?.severity, 0, 7, 5)), 7); return { ts: when(x.time_stamp || x.timestamp, now), system: str(x.request?.headers?.Host || x.request?.headers?.host || x.host_ip, 60) || 'WAF', type: 'web_attack', level: sev <= 2 ? 9 : 6, actor: null, ip: ip(x.client_ip), n: 0, text: str(m[0]?.message || m[0]?.data?.msg || 'WAF', 240), ext: str(x.unique_id || x.id, 100) }; };
/* One syslog line (RFC 5424 or 3164), as {"line": "..."} or plain text. Only sshd and sudo lines are understood; the rest is kept as activity. */
const syslog = (r, now) => {
  const line = str(r.line ?? r.message, 1000); if (!line) throw new Http(400, 'bad_line');
  const a = line.match(/^(?:<(\d{1,3})>)?1 (\S+) (\S+) (\S+) \S+ \S+ (?:-|\[.*?\]) ?(.*)$/), b = !a && line.match(/^(?:<(\d{1,3})>)?([A-Z][a-z]{2} [ \d]\d \d\d:\d\d:\d\d) (\S+) ([^\s:[]+)(?:\[\d+\])?: ?(.*)$/);
  const [, pri, at, host, app, msg] = a || b || [null, null, null, 'syslog', '', line], sev = pri ? Number(pri) % 8 : 6;
  const o = { ts: a ? when(at, now) : now, system: host, actor: null, ip: null, n: 0, level: sev <= 2 ? 10 : 3, text: str(msg, 240), type: 'alert', ext: null };
  let m; if (/sshd/.test(app) && (m = msg.match(/^(Failed|Accepted) \S+ for (?:invalid user )?(\S+) from (\S+)/))) return { ...o, type: m[1] === 'Failed' ? 'login_failed' : 'login_ok', actor: str(m[2]), ip: ip(m[3]), level: 3 };
  return o;
};
export const KINDS = {
  api: { f: native, quiet: 1440 }, wazuh: { f: wazuh, quiet: 60 }, m365: { f: m365, quiet: 240 }, google: { f: google, quiet: 240 }, crowdsec: { f: crowdsec, quiet: 1440 }, waf: { f: waf, quiet: 1440 }, syslog: { f: syslog, quiet: 240 },
  nuclei: { quiet: 10080, flaws: true },
};
export function parse(kind, rows, now) {
  const out = [];
  for (const r of rows) { let v; try { v = KINDS[kind].f(r, now); } catch (e) { throw e instanceof Http ? e : new Http(400, 'bad_rows'); } for (const e of [].concat(v)) out.push(e); }
  if (out.length > 5000) throw new Http(400, 'bad_rows');
  return out;
}
export function readRows(raw, kind) {
  const t = raw.trim(); let rows; if (!t) return [];
  if (kind === 'syslog' && !/^[[{]/.test(t)) return t.split('\n').filter((l) => l.trim()).slice(0, 5001).map((line) => ({ line }));
  try {
    if (t.startsWith('[')) rows = JSON.parse(t);
    else { const lines = t.split('\n').filter((l) => l.trim()); rows = lines.length > 1 && lines.every((l) => l.trim().startsWith('{') && l.trim().endsWith('}')) ? lines.map((l) => JSON.parse(l)) : [JSON.parse(t)]; }
  } catch { throw new Http(400, 'bad_json'); }
  if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) throw new Http(400, 'bad_rows');
  if (kind === 'api') rows = rows.flatMap((r) => (Array.isArray(r.events) ? r.events : [r]));
  if (rows.length > 5000 || rows.some((r) => !r || typeof r !== 'object')) throw new Http(400, 'bad_rows');
  return rows;
}
