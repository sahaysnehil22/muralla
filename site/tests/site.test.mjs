// The website: what the build refuses, what visitors get, and the contact endpoint.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const here = fileURLToPath(new URL('..', import.meta.url)), tmp = mkdtempSync(join(tmpdir(), 'sitio-')), filled = JSON.parse(readFileSync(join(here, 'tests/filled.json'))), blank = Object.fromEntries(Object.keys(filled).map((k) => [k, '']));
let n = 0; const build = (c) => { const out = join(tmp, `s${n++}`), f = `${out}.json`; writeFileSync(f, JSON.stringify(c)); const r = spawnSync(process.execPath, [join(here, 'build.mjs'), '--config', f, '--out', out], { encoding: 'utf8' }); return { out, ok: r.status === 0, said: r.stdout + r.stderr, page: (p) => readFileSync(join(out, p), 'utf8') }; };
const empty = build(blank), full = build(filled), kids = [];
test.after(() => { kids.forEach((k) => k.kill()); rmSync(tmp, { recursive: true, force: true }); });
// Short failures: the page itself is never printed.
assert.doesNotMatch = (t, r, m = '') => { const x = t.match(r); assert.ok(!x, `${m} must not contain ${r}: ${x && x[0]}`); };
assert.match = (t, r, m = '') => assert.ok(r.test(t), `${m} lacks ${r}`);
const htmls = (b) => ['', 'en/'].flatMap((d) => readdirSync(join(b.out, d)).filter((f) => f.endsWith('.html') && f !== '404.html').map((f) => d + f));

test('builds in both languages with and without the company details', () => { assert.ok(empty.ok, empty.said); assert.ok(full.ok, full.said); assert.equal(htmls(empty).length, 36); });
test('with nothing configured no contact, price or company detail appears', () => {
  for (const f of htmls(empty)) { const h = empty.page(f); assert.doesNotMatch(h, /mailto:|wa\.me|data-lead|Desde S\/|más IGV|SU CORREO|\[\[|<!--(if|part)/, f); if (!/incidente|informe/.test(f)) assert.doesNotMatch(h, /\bRUC\b/, f); }
  assert.match(empty.page('index.html'), /Abrir la demostración/); assert.match(empty.said, /CONTACT_EMAIL, WHATSAPP_NUMBER/);
});
test('configured details reach the page in each language', () => {
  const es = full.page('index.html'), en = full.page('en/index.html');
  assert.match(es, /https:\/\/wa\.me\/51900000000/); assert.match(es, /mailto:contacto@ejemplo/); assert.match(es, /Desde S\/ 1\.111/); assert.match(es, /más IGV/); assert.match(en, /From S\/ 1,111/); assert.match(en, /From S\/ 3,333 a month/); assert.match(es, /RUC 20000000000/); assert.match(es, /Persona de Prueba/);
});
test('the build refuses wrong or premature settings', () => {
  for (const [c, why] of [[{ WHATSAPP_NUMBER: '123' }, /WHATSAPP/], [{ CONTACT_EMAIL: 'nada' }, /CONTACT_EMAIL/], [{ SITE_URL: 'http://x.pe' }, /SITE_URL/], [{ COMPANY_RUC: '12' }, /RUC/], [{ PRICE_DIAGNOSTIC: 'S/ 5' }, /PRICE/], [{ LEAD_ENDPOINT: '/contacto' }, /reviewed privacy notice/], [{ ANALYTICS_HOST: 'https://m.test', ANALYTICS_SRC: 'https://m.test/a.js' }, /reviewed privacy notice/], [{ LEGAL_REVIEWED_BY: 'x', LEGAL_REVIEWED_ON: 'y' }, /missing/], [{ PILOT_TERMS_ES: 'Garantizamos que nadie entra.', PILOT_TERMS_EN: 'We block attacks 24/7.' }, /claim/]]) {
    const b = build({ ...filled, ...c }); assert.ok(!b.ok, JSON.stringify(c)); assert.match(b.said, why); assert.ok(!existsSync(join(b.out, 'index.html')), 'nothing half built is left');
  }
});
test('every page has its language, title, one h1, a main part and a skip link', () => {
  for (const f of htmls(full)) { const h = full.page(f), body = h.slice(h.indexOf('<div id="app">'), h.includes('<template') ? h.indexOf('<template id="page">') : undefined); assert.match(h, new RegExp(`<html lang="${f.startsWith('en/') ? 'en' : 'es'}">`)); assert.match(h, /<title>[^<]{5,}<\/title>/); assert.equal((body.match(/<h1/g) || []).length, 1, f); assert.equal((body.match(/id="contenido"/g) || []).length, 1, f); assert.match(h, /class="skip" href="#contenido"/); }
});
test('search data: canonical, alternates, share card, sitemap, valid structured data', () => {
  const h = full.page('en/clinicas.html'); for (const r of [/canonical" href="https:\/\/ejemplo\.test\.pe\/en\/clinicas\.html"/, /hreflang="es" href="https:\/\/ejemplo\.test\.pe\/clinicas\.html"/, /og:image" content="https:\/\/ejemplo\.test\.pe\/og\.png"/]) assert.match(h, r);
  assert.match(full.page('sitemap.xml'), /blog-peru\.html/); assert.doesNotMatch(full.page('sitemap.xml'), /consola|privacidad/); assert.match(full.page('robots.txt'), /Sitemap: https/); assert.ok(!existsSync(join(empty.out, 'sitemap.xml')));
  let k = 0; for (const f of htmls(full)) for (const [, j] of full.page(f).matchAll(/ld\+json">(.*?)<\/script>/g)) { assert.ok(JSON.parse(j)['@context']); k++; } assert.ok(k >= 16, `${k}`);
  for (const f of ['consola', 'privacidad']) assert.match(full.page(`${f}.html`), /noindex/);
});
test('every internal link and file exists', () => {
  for (const f of htmls(full)) for (const [, u] of full.page(f).matchAll(/(?:href|src)="([^"]+)"/g)) { if (/^(https:|mailto:|data:|\{\{)/.test(u)) continue; const [p, id] = u.split('#'), q = p ? new URL(p, `http://x/${f}`).pathname.slice(1) : f; assert.ok(existsSync(join(full.out, q)), `${f} -> ${u}`); if (id) assert.match(full.page(q), new RegExp(`id="${id}"`), `${f} -> ${u}`); }
});
test('legal pages say they are pending until a reviewed text exists', () => { for (const p of ['privacidad', 'terminos', 'tratamiento']) { assert.match(full.page(`${p}.html`), /Pendiente de revisión legal/); assert.match(full.page(`en/${p}.html`), /Pending legal review/); } });
test('the demo says it is a demo', () => { for (const p of ['consola', 'incidente', 'reparaciones', 'evidencia', 'ajustes']) { assert.match(empty.page(`${p}.html`), /Demostración\. La entidad, los datos y las conexiones son inventados/); assert.match(empty.page(`en/${p}.html`), /Demonstration\./); } });
test('stays under the weight budget: 150 KB compressed per page, 30 KB for articles without the map', () => {
  const size = (f) => (f.endsWith('.woff2') ? statSync(join(full.out, f)).size : gzipSync(readFileSync(join(full.out, f))).length), rows = [];
  for (const f of readdirSync(full.out).filter((x) => x.endsWith('.html') && x !== '404.html')) { const h = full.page(f), parts = [f, ...[...h.matchAll(/<(?:script src|link rel="(?:stylesheet|preload)" href)="([^"]+)"/g)].map((m) => m[1])], kb = parts.reduce((a, x) => a + size(x), 0) / 1024, own = parts.filter((x) => !x.endsWith('.woff2')).reduce((a, x) => a + size(x), 0) / 1024; rows.push([f, kb.toFixed(1), own.toFixed(1)]); assert.ok(kb < 150, `${f} ${kb}`); if (f.startsWith('blog-')) assert.ok(own < 30, `${f} ${own}`); }
  if (process.env.SHOW) console.table(rows);
});

const serve = async (dir, env) => { const port = 19400 + n++; const k = spawn(process.execPath, [join(here, 'serve.mjs')], { env: { ...process.env, PORT: port, SITE_DIR: dir, ...env }, stdio: 'ignore' }); kids.push(k); for (let i = 0; i < 80; i++) { try { await fetch(`http://127.0.0.1:${port}/`); break; } catch { await new Promise((r) => setTimeout(r, 50)); } } return `http://127.0.0.1:${port}`; };
test('server: security headers, compression, no way out of the folder', async () => {
  const u = await serve(empty.out, {}), r = await fetch(u); assert.match(r.headers.get('content-security-policy'), /default-src 'none'; script-src 'self';/); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.equal(r.headers.get('content-encoding'), 'gzip');
  for (const p of ['/%2e%2e/s0.json', '/..%2fs0.json', '/%00', '/nada', '//etc/passwd', '/..%2f..%2f..%2fetc%2fpasswd']) assert.equal((await fetch(u + p)).status, 404, p); assert.equal((await fetch(`${u}/%zz`)).status, 400);
  assert.equal((await fetch(`${u}/contacto`, { method: 'POST', body: '{}' })).status, 405, 'no contact storage unless asked for');
});
test('contact endpoint: consent, hidden field, limits and a private file', async () => {
  const f = join(tmp, 'contactos.jsonl'); writeFileSync(f, `${JSON.stringify({ nombre: 'viejo', recibido: '2020-01-01T00:00:00Z' })}\n`);
  const u = await serve(full.out, { LEADS_FILE: f }), good = { nombre: 'Ana\n Prueba', contacto: 'ana@ejemplo.test', rubro: 'Hotel', tamano: 'De 26 a 100', acepto: 'si' }, post = (b, h = {}) => fetch(`${u}/contacto`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: typeof b === 'string' ? b : JSON.stringify(b) });
  assert.equal(readFileSync(f, 'utf8'), '', 'old contacts are deleted'); assert.equal((await post(good)).status, 200); assert.equal((await post({ ...good, acepto: '' })).status, 400); assert.equal((await post({ ...good, web: 'x' })).status, 200); assert.equal((await post(good, { origin: 'https://otro.test' })).status, 403); assert.equal((await post('{')).status, 400);
  const rows = readFileSync(f, 'utf8').trim().split('\n'); assert.equal(rows.length, 1); assert.equal(JSON.parse(rows[0]).nombre, 'Ana  Prueba'); assert.equal(JSON.parse(rows[0]).acepto, true); assert.equal(statSync(f).mode & 0o777, 0o600);
  assert.equal((await post(good)).status, 200); assert.equal((await post(good)).status, 429, 'sixth try in an hour');
});
