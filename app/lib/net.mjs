import { BlockList, isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';

/* Addresses a webhook must never reach unless the operator lists the host in WEBHOOK_ALLOW_HOSTS. */
const inside = new BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) inside.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) inside.addSubnet(a, n, 'ipv6');
/* IPv4 dressed as IPv6 is always refused: no real service needs it, and Node's list would match it against plain IPv4. */
export const isInside = (ip) => { const f = isIP(ip); return !f || (f === 6 && new URL(`http://[${ip.split('%')[0]}]`).hostname.startsWith('[::ffff:')) || inside.check(ip, f === 6 ? 'ipv6' : 'ipv4'); };

/* Resolve once, check every address, then connect to the checked one, so DNS cannot change its mind in between. */
export async function target(raw, allow = []) {
  let u; try { u = new URL(raw); } catch { throw new Error('bad_url'); }
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase(), ok = allow.includes(host);
  if (u.username || u.password) throw new Error('bad_url');
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ok && ['127.0.0.1', 'localhost', '::1'].includes(host))) throw new Error('https_needed');
  const found = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true }).catch(() => { throw new Error('host_not_found'); });
  if (!found.length) throw new Error('host_not_found');
  if (!ok && found.some((a) => isInside(a.address))) throw new Error('private_address');
  return { u, host, at: found[0] };
}
export const post = async (raw, body, headers = {}, o = {}) => (await call(raw, { ...o, method: 'POST', body, headers })).text;
export async function call(raw, { method = 'GET', body = '', headers = {}, allow = [], timeout = 8000, ca } = {}) {
  const { u, host, at } = await target(raw, allow), lib = u.protocol === 'https:' ? https : http;
  return new Promise((ok, no) => {
    const req = lib.request(u, { method, ca, servername: isIP(host) ? undefined : host, agent: false, headers: { 'content-length': Buffer.byteLength(body), 'user-agent': 'Muralla', ...headers }, lookup: (_, o, cb) => (o.all ? cb(null, [at]) : cb(null, at.address, at.family)) }, (res) => {
      let n = 0, text = '', big = false; res.setEncoding('utf8'); res.on('data', (d) => { n += d.length; if (n > 262144) { big = true; res.destroy(); } else text += d; });
      const end = () => { clearTimeout(t); if (big || !res.complete) return no(new Error('answer_cut')); if (res.statusCode >= 300 && res.statusCode < 400) no(new Error('redirect_refused')); else if (res.statusCode >= 400) no(Object.assign(new Error('status_' + res.statusCode), { status: res.statusCode })); else ok({ status: res.statusCode, text }); };
      res.on('end', end); res.on('close', end);
    });
    const t = setTimeout(() => req.destroy(new Error('timeout')), timeout);
    req.on('error', (e) => { clearTimeout(t); no(new Error(e.code || e.message)); }); req.end(body);
  });
}
