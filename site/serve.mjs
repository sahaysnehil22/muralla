// Serves ./dist for local use and small deployments. Node 22+, no packages.
// Contacts are only accepted when LEADS_FILE is set; they go to that file and nowhere else.
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { appendFileSync, chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const env = process.env, root = resolve(env.SITE_DIR || fileURLToPath(new URL('./dist', import.meta.url))), port = Number(env.PORT || 3000), host = env.HOST || '127.0.0.1';
const LEADS = env.LEADS_FILE || '', DAYS = Number(env.LEADS_DAYS || 180), PROXY = env.TRUST_PROXY === '1';
if (!existsSync(join(root, 'index.html'))) { console.error('Build the site first: node site/build.mjs'); process.exit(1); }
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const headers = { ...JSON.parse(readFileSync(`${root}.headers.json`, 'utf8')), 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=()', 'cross-origin-opener-policy': 'same-origin' };
const cache = new Map(), hits = new Map();

function clean() {
  const now = Date.now(); for (const [k, v] of hits) if (now - v.at > 3600e3) hits.delete(k);
  if (!LEADS || !existsSync(LEADS)) return;
  const rows = readFileSync(LEADS, 'utf8').split('\n').filter(Boolean), keep = rows.filter((r) => { try { return now - Date.parse(JSON.parse(r).recibido) < DAYS * 864e5; } catch { return false; } });
  if (keep.length !== rows.length) { writeFileSync(`${LEADS}.new`, keep.length ? `${keep.join('\n')}\n` : '', { mode: 0o600 }); renameSync(`${LEADS}.new`, LEADS); }
}
clean(); setInterval(clean, 3600e3).unref();

async function contact(req, res) {
  const send = (code, ok) => { if ((req.headers['content-type'] || '').startsWith('application/json')) res.writeHead(code, { ...headers, 'content-type': 'application/json' }).end(JSON.stringify({ ok })); else res.writeHead(ok ? 303 : code, { ...headers, ...(ok && { location: '/index.html#demo' }), 'content-type': 'text/plain; charset=utf-8' }).end(ok ? '' : 'No se pudo enviar.'); };
  const from = req.headers.origin, own = `${req.headers['x-forwarded-proto'] && PROXY ? req.headers['x-forwarded-proto'] : 'http'}://${req.headers.host}`;
  if (from && from !== own) return send(403, false);
  const ip = (PROXY && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress, h = hits.get(ip) || { n: 0, at: Date.now() };
  if (hits.size > 5000 && !hits.has(ip)) return send(429, false);
  h.n++; hits.set(ip, h); if (h.n > 5) return send(429, false);
  let raw = ''; for await (const c of req) { raw += c; if (raw.length > 8192) { send(413, false); return req.destroy(); } }
  let d; try { d = (req.headers['content-type'] || '').startsWith('application/json') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw)); } catch { return send(400, false); }
  const t = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '');
  const row = { nombre: t(d?.nombre, 80), contacto: t(d?.contacto, 120), rubro: t(d?.rubro, 60), tamano: t(d?.tamano, 40) };
  if (d?.web) return send(200, true); // a machine filled the hidden field: say yes and keep nothing
  if (d?.acepto !== 'si' || Object.values(row).some((v) => !v) || !/@|\d{6}/.test(row.contacto)) return send(400, false);
  try { appendFileSync(LEADS, `${JSON.stringify({ ...row, idioma: d.idioma === 'en' ? 'en' : 'es', acepto: true, recibido: new Date().toISOString() })}\n`, { mode: 0o600 }); chmodSync(LEADS, 0o600); } catch { return send(503, false); }
  send(200, true);
}

http.createServer(async (req, res) => {
  let path;
  try { path = normalize(decodeURIComponent(new URL(`http://x${req.url}`).pathname)); } catch { return res.writeHead(400, headers).end(); }
  if (path === '/contacto' && LEADS) return req.method === 'POST' ? contact(req, res).catch(() => { if (!res.headersSent) res.writeHead(400, headers); res.end(); }) : res.writeHead(405, { ...headers, allow: 'POST' }).end();
  if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { ...headers, allow: 'GET, HEAD' }).end();
  if (path.endsWith(sep)) path += 'index.html';
  const file = join(root, path), ext = extname(file);
  try {
    if (!file.startsWith(root + sep) || path.includes('\0')) throw 0;
    let body = cache.get(file); if (!body) { const raw = await readFile(file); body = { raw, gz: ['.html', '.js', '.css', '.svg', '.xml', '.txt'].includes(ext) ? gzipSync(raw, { level: 9 }) : null }; cache.set(file, body); }
    const gz = body.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || ''), b = gz ? body.gz : body.raw;
    res.writeHead(200, { ...headers, 'content-type': types[ext] || 'application/octet-stream', 'content-length': b.length, vary: 'accept-encoding', ...(gz && { 'content-encoding': 'gzip' }), 'cache-control': ext === '.woff2' ? 'public, max-age=31536000' : ext === '.html' ? 'no-cache' : 'public, max-age=3600' }).end(req.method === 'HEAD' ? undefined : b);
  } catch { res.writeHead(404, { ...headers, 'content-type': types['.html'] }).end(req.method === 'HEAD' ? undefined : await readFile(join(root, '404.html'))); }
}).listen(port, host, () => console.log(`Muralla site: http://${host}:${port}`));
