import { join } from 'node:path';
import { existsSync } from 'node:fs';

/* Every setting comes from the environment. Problems are collected, so the operator sees them all at once. */
export function readConfig(env, here) {
  const bad = [], on = (k) => env[k] === '1', num = (k, d, lo, hi) => { if (env[k] === undefined || env[k] === '') return d; const n = Number(env[k]); if (!Number.isFinite(n) || n < lo || n > hi) { bad.push(`${k} must be a number from ${lo} to ${hi}`); return d; } return n; };
  const url = (k, schemes) => { if (!env[k]) return ''; try { const u = new URL(env[k]); if (!schemes.includes(u.protocol)) throw 0; return env[k].replace(/\/$/, ''); } catch { bad.push(`${k} must be a full ${schemes.join(' or ').replaceAll(':', '')} address`); return ''; } };
  const data = env.DATA_DIR || join(here, 'data'), demo = on('DEMO');
  const c = {
    data, demo, port: num('PORT', 8080, 1, 65535), host: env.HOST || '127.0.0.1', https: on('HTTPS'), proxy: on('TRUST_PROXY'),
    secrets: env.SECRETS_DIR || join(data, 'secrets'), auditDir: env.AUDIT_DIR || join(data, 'audit'), backups: env.BACKUP_DIR || join(data, 'backups'),
    offsite: env.BACKUP_OFFSITE_DIR || '', backupKeep: num('BACKUP_KEEP', 14, 2, 400), anchorDir: env.AUDIT_ANCHOR_DIR || '', anchorHook: url('AUDIT_ANCHOR_WEBHOOK', ['https:']),
    org: env.ORG_NAME || (demo ? 'Caja Valle Claro (ficticia)' : 'Muralla'), site: url('SITE_URL', ['https:', 'http:']), url: url('PUBLIC_URL', ['https:', 'http:']),
    hook: url('RESPONSE_WEBHOOK', ['https:']), hookKey: env.RESPONSE_SECRET || '', allowHosts: (env.WEBHOOK_ALLOW_HOSTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    smtp: { host: env.SMTP_HOST || '', port: num('SMTP_PORT', 587, 1, 65535), user: env.SMTP_USER || '', pass: env.SMTP_PASS || '', from: env.SMTP_FROM || '', tls: env.SMTP_TLS || 'starttls' },
    whatsapp: { base: env.WHATSAPP_API_BASE || 'https://graph.facebook.com/v23.0', phone: env.WHATSAPP_PHONE_ID || '', token: env.WHATSAPP_TOKEN || '', template: env.WHATSAPP_TEMPLATE || '' },
    sms: { base: env.SMS_API_BASE || 'https://api.twilio.com/2010-04-01', sid: env.SMS_ACCOUNT_SID || '', token: env.SMS_AUTH_TOKEN || '', from: env.SMS_FROM || '' },
    retention: num('RETENTION_DAYS', 730, 1, 3650), evidence: num('EVIDENCE_DAYS', 1825, 365, 7300), metrics: env.METRICS_TOKEN || '', drillStep: num('DRILL_STEP_MS', 1900, 50, 10000),
    email: (env.ADMIN_EMAIL || '').trim().toLowerCase(), password: env.ADMIN_PASSWORD || '', diskMinMb: num('DISK_MIN_MB', 1000, 0, 1000000),
  };
  /* Systems that can refuse traffic. All of a group or none of it. Plain http only for this same machine. */
  const group = (name, keys, build) => { const set = keys.filter((k) => env[k]); if (!set.length) return null; const gone = keys.filter((k) => !env[k]); if (gone.length) { bad.push(`${name}: also set ${gone.join(', ')}`); return null; } const u = url(keys[0], ['https:', 'http:']); if (!u) return null; if (u.startsWith('http:') && !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(u).hostname)) { bad.push(`${keys[0]} must use https unless it is on this same machine`); return null; } return build(u); };
  const caFile = (k) => { if (env[k] && !existsSync(env[k])) bad.push(`${k}: that file does not exist`); return env[k] || ''; };
  c.crowdsec = group('CrowdSec', ['CROWDSEC_URL', 'CROWDSEC_MACHINE', 'CROWDSEC_PASSWORD'], (u) => ({ url: u.replace(/\/v1$/, ''), machine: env.CROWDSEC_MACHINE, password: env.CROWDSEC_PASSWORD, ca: caFile('CROWDSEC_CA') }));
  c.wazuh = group('Wazuh', ['WAZUH_API_URL', 'WAZUH_API_USER', 'WAZUH_API_PASSWORD', 'WAZUH_AGENTS'], (u) => { const agents = [...new Set(env.WAZUH_AGENTS.split(',').map((s) => s.trim()))]; if (agents.some((a) => !/^\d{3,8}$/.test(a) || Number(a) === 0) || agents.length > 50) bad.push('WAZUH_AGENTS is a list of agent numbers such as 001,004. "all" and 000 are not accepted'); return { url: u, user: env.WAZUH_API_USER, password: env.WAZUH_API_PASSWORD, ca: caFile('WAZUH_API_CA'), agents, seconds: num('WAZUH_BLOCK_SECONDS', 3600, 60, 86400) }; });
  if (demo && (c.crowdsec || c.wazuh)) bad.push('DEMO=1 cannot be connected to CrowdSec or Wazuh');
  if (c.hook && c.hookKey.length < 24) bad.push('RESPONSE_SECRET must have at least 24 characters');
  if (c.metrics && c.metrics.length < 24) bad.push('METRICS_TOKEN must have at least 24 characters');
  if (c.retention < 730 && !on('RETENTION_BELOW_TWO_YEARS')) bad.push('RETENTION_DAYS is under 730. D.S. 016-2024-JUS art. 46 asks for two years of logs. Set RETENTION_BELOW_TWO_YEARS=1 only with written advice');
  if (!['starttls', 'tls', 'none'].includes(c.smtp.tls)) bad.push('SMTP_TLS must be starttls, tls or none');
  if (c.smtp.host && !c.smtp.from) bad.push('SMTP_FROM is needed with SMTP_HOST');
  if (c.smtp.tls === 'none' && c.smtp.host && !['127.0.0.1', 'localhost', '::1'].includes(c.smtp.host)) bad.push('SMTP_TLS=none is only allowed for a mail server on this same machine');
  if (env.INGEST_TOKEN) bad.push('INGEST_TOKEN no longer exists. Create one token per source: node cli.mjs source-add');
  if (demo) { // demo data must never sit behind a real address
    if (c.https || c.proxy) bad.push('DEMO=1 cannot be used with HTTPS=1 or TRUST_PROXY=1');
    if (!['127.0.0.1', 'localhost', '::1'].includes(c.host)) bad.push('DEMO=1 only listens on this machine (HOST=127.0.0.1)');
  }
  return { cfg: c, bad };
}
export const legacy = (cfg, name) => { const f = join(cfg.data, name); return existsSync(f) ? f : null; };
