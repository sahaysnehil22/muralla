// Builds the website: node build.mjs [--config file] [--out dir]. Node 22+, no packages.
// Spanish is the source. Every English text lives in src/en.json or beside its Spanish text in src/data.
// The build stops if a translation is missing, a placeholder would reach a visitor, or a claim breaks the rules.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { badClaims } from '../tools/claims.mjs';
import { LEGAL, PACKAGES, SECTORS } from './src/data/sectors.mjs';

const here = fileURLToPath(new URL('.', import.meta.url)), src = join(here, 'src');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('--out', join(here, 'dist'))), C = JSON.parse(readFileSync(arg('--config', join(here, 'config.json')), 'utf8'));
const read = (p) => readFileSync(join(src, p), 'utf8');
const problems = [], say = (...a) => problems.push(a.join(' '));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&');

/* ---- Configuration ---- */
for (const k of Object.keys(C)) if (typeof C[k] !== 'string') say(`config: ${k} must be text`); else C[k] = C[k].trim();
const url = C.SITE_URL.replace(/\/$/, ''), phone = C.WHATSAPP_NUMBER.replace(/[^\d]/g, '');
if (url && !/^https:\/\/[a-z0-9.-]+$/i.test(url)) say('config: SITE_URL must look like https://example.com');
if (C.CONTACT_EMAIL && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(C.CONTACT_EMAIL)) say('config: CONTACT_EMAIL is not an email address');
if (C.WHATSAPP_NUMBER && !/^\d{10,15}$/.test(phone)) say('config: WHATSAPP_NUMBER needs the country code, for example 51 and nine digits');
if (C.COMPANY_RUC && !/^\d{11}$/.test(C.COMPANY_RUC)) say('config: COMPANY_RUC has 11 digits');
if (C.LEAD_ENDPOINT && C.LEAD_ENDPOINT !== '/contacto') say('config: LEAD_ENDPOINT can only be /contacto, served by serve-site.mjs');
for (const k of ['PRICE_DIAGNOSTIC', 'PRICE_HARDENING', 'PRICE_SOC_MONTHLY']) if (C[k] && !/^\d{3,7}$/.test(C[k])) say(`config: ${k} is a whole number of soles without symbols`);
if (C.ANALYTICS_SRC && !(C.ANALYTICS_HOST.startsWith('https://') && C.ANALYTICS_SRC.startsWith(C.ANALYTICS_HOST + '/'))) say('config: ANALYTICS_SRC must start with ANALYTICS_HOST, and both with https://');
const reviewed = Boolean(C.LEGAL_REVIEWED_BY && C.LEGAL_REVIEWED_ON);
if (!reviewed && (C.LEAD_ENDPOINT || C.ANALYTICS_SRC)) say('config: storing contacts or measuring visits needs a reviewed privacy notice first (LEGAL_REVIEWED_BY and LEGAL_REVIEWED_ON)');
const has = {
  email: Boolean(C.CONTACT_EMAIL), whatsapp: Boolean(phone), contact: Boolean(C.CONTACT_EMAIL || phone), endpoint: Boolean(C.LEAD_ENDPOINT),
  company: Boolean(C.COMPANY_NAME && C.COMPANY_RUC && C.COMPANY_ADDRESS), specialist: Boolean(C.SPECIALIST_NAME && C.SPECIALIST_CREDENTIALS_ES && C.SPECIALIST_CREDENTIALS_EN), dpo: Boolean(C.DPO_NAME && C.DPO_CREDENTIALS_ES && C.DPO_CREDENTIALS_EN),
  pilot: Boolean(C.PILOT_TERMS_ES && C.PILOT_TERMS_EN), reviewed,
};
has.team = has.specialist || has.dpo;

/* ---- Words ---- */
const EN = JSON.parse(read('en.json')), used = new Set();
const pair = ([es, en]) => { if (!en) say('no English for:', es); if (EN[es] && EN[es] !== en) say('two English texts for:', es); EN[es] = en; return es; };
const P = (x) => esc(pair(x));
const SAME = new Set(readFileSync(join(src, 'same.txt'), 'utf8').split('\n').filter(Boolean));
const word = (raw, where) => {
  const k = raw.trim(); if (!k) return raw;
  let v;
  if (Object.hasOwn(EN, k)) { used.add(k); v = EN[k]; }
  else if (/^\d{1,3}(\.\d{3})+$/.test(k)) v = k.replaceAll('.', ',');
  else if (/^Faltan (\d+) pasos$/.test(k)) v = k.replace(/^Faltan (\d+) pasos$/, '$1 steps left');
  else { if (/\p{L}{3}/u.test(k) && !/^[0-9a-f]{16}$/.test(k) && !SAME.has(k) && k !== C.CONTACT_EMAIL) say(`${where}: no English for "${k.slice(0, 110)}"`); v = k; }
  return raw.replace(k, () => v);
};

if (has.company) SAME.add(`${C.COMPANY_NAME}. RUC ${C.COMPANY_RUC}. ${C.COMPANY_ADDRESS}`);

/* ---- A tiny HTML reader, enough for our own well-formed templates ---- */
const VOID = new Set('area,base,br,col,embed,hr,img,input,link,meta,source,track,wbr'.split(','));
function parse(html) {
  const root = { kids: [] }, stack = [root]; let m;
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>|[^<]+/g; let at = 0;
  while ((m = re.exec(html))) {
    if (m.index !== at) throw new Error(`HTML not understood near: ${html.slice(at, at + 90)}`);
    at = re.lastIndex; const top = stack[stack.length - 1];
    if (m[0].startsWith('<!--')) continue;
    if (!m[2]) { top.kids.push({ text: m[0] }); continue; }
    if (m[1]) { if (top.tag !== m[2]) throw new Error(`</${m[2]}> closes <${top.tag}> near: ${html.slice(Math.max(0, at - 120), at)}`); stack.pop(); continue; }
    const node = { tag: m[2], attrs: [...m[3].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map((a) => [a[1], a[2]]), kids: [] };
    top.kids.push(node); if (!m[4] && !VOID.has(m[2])) stack.push(node); else node.closed = Boolean(m[4]);
  }
  if (at !== html.length || stack.length > 1) throw new Error(`unclosed <${stack[stack.length - 1].tag}>`);
  return root.kids;
}

/* ---- Parts, conditions and placeholders ---- */
const logo = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 9h13M10 4l5 5-5 5"/></svg>';
const W = 'max-width: 1320px; margin: 0 auto; padding-left: clamp(20px, 4vw, 60px); padding-right: clamp(20px, 4vw, 60px); box-sizing: border-box';
const H2 = 'margin: 0; font-size: clamp(40px, 5.8vw, 88px); line-height: 0.98; font-weight: 560; letter-spacing: -0.04em; text-wrap: balance';
const soles = (n) => `S/ ${Number(n).toLocaleString('de-DE')}`, solesEn = (n) => `S/ ${Number(n).toLocaleString('en-US')}`;
const price = (p) => (C[p.key] ? `<p style="margin: 26px 0 0; font-size: 30px; font-weight: 560; letter-spacing: -0.03em">${P([`Desde ${soles(C[p.key])}${p.monthly ? ' al mes' : ''}`, `From ${solesEn(C[p.key])}${p.monthly ? ' a month' : ''}`])}</p><p style="margin: 4px 0 0; font-size: 16px">${P(['En soles, más IGV', 'In soles, plus IGV (Peru’s sales tax)'])}</p>` : '');
const PART = {
  packages: () => `<section id="paquetes" style="background: #eef0f7; color: #07080e"><div style="${W}; padding-top: 120px; padding-bottom: 110px"><div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 28px 60px; margin-bottom: 64px"><h2 class="up" style="${H2}; max-width: 12ch">${P(['Se empieza por saber cómo está', 'It starts with knowing where you stand'])}</h2><p style="margin: 0; max-width: 40ch; font-size: 19px; line-height: 1.5">${P(['Tres trabajos que se contratan por separado. El diagnóstico va primero.', 'Three jobs you can hire separately. The diagnostic comes first.'])}</p></div><div class="pk">${PACKAGES.map((p) => `<div><h3 style="margin: 0; font-size: 34px; line-height: 1.05; font-weight: 560; letter-spacing: -0.03em">${P(p.name)}</h3><p style="margin: 16px 0 0; max-width: 34ch; font-size: 18px; line-height: 1.45">${P(p.what)}</p>${price(p)}<ul>${p.list.map((l) => `<li>${P(l)}</li>`).join('')}</ul></div>`).join('')}</div>${has.pilot ? `<p style="margin: 34px 0 0; max-width: 70ch; font-size: 18px; line-height: 1.5"><strong style="font-weight: 600">${P(['Piloto', 'Pilot'])}</strong> <span>${P([C.PILOT_TERMS_ES, C.PILOT_TERMS_EN])}</span></p>` : ''}</div></section>`,
  sectors: () => `<section id="rubros" class="sec" style="background: #eef0f7; color: #07080e"><div style="${W}; padding-top: 30px; padding-bottom: 130px"><h2 class="up" style="${H2}; max-width: 14ch; margin-bottom: 56px">${P(['Cada rubro guarda algo distinto', 'Every sector keeps something different'])}</h2>${SECTORS.map((s) => `<a class="row3" href="${s.slug}.html"><span style="font-size: clamp(28px, 3.2vw, 44px); line-height: 1.05; font-weight: 560; letter-spacing: -0.035em">${P(s.name)}</span><span style="font-size: 18px; line-height: 1.45">${P(s.short)}</span>${logo.replace('18"', '24"').replace('height="18"', 'height="24"')}</a>`).join('')}</div></section>`,
  team: () => (has.team ? `<section id="equipo" style="background: #ffffff; color: #07080e"><div style="${W}; padding-top: 110px; padding-bottom: 110px"><h2 class="up" style="${H2}; max-width: 12ch; margin-bottom: 50px">${P(['Quién responde por el servicio', 'Who answers for the service'])}</h2><div class="pk">${[['SPECIALIST', ['Especialista en ciberseguridad', 'Cybersecurity specialist']], ['DPO', ['Oficial de datos personales', 'Personal data officer']]].filter(([k]) => has[k.toLowerCase()]).map(([k, role]) => { SAME.add(C[`${k}_NAME`]); return `<div><h3 style="margin: 0; font-size: 30px; line-height: 1.1; font-weight: 560; letter-spacing: -0.025em">${esc(C[`${k}_NAME`])}</h3><p style="margin: 10px 0 0; font-size: 18px">${P(role)}</p><p style="margin: 16px 0 0; max-width: 40ch; font-size: 17px; line-height: 1.5">${P([C[`${k}_CREDENTIALS_ES`], C[`${k}_CREDENTIALS_EN`]])}</p></div>`; }).join('')}</div></div></section>` : ''),
  contact: () => {
    const demo = `<a class="bt" href="consola.html" style="--h: #ffffff; --t: #07080e; display: inline-flex; align-items: center; gap: 14px; min-height: 56px; padding: 0 26px; border-radius: 4px; background: #07080e; color: #ffffff; font-size: 17px; font-weight: 600; text-decoration: none">${P(['Abrir la demostración', 'Open the demo'])}${logo}</a>`;
    const head = (t) => `<h2 class="up" style="margin: 0; font-size: clamp(48px, 8.4vw, 128px); line-height: 0.92; font-weight: 560; letter-spacing: -0.05em; text-wrap: balance; max-width: 11ch">${P(t)}</h2>`;
    if (!has.contact) return `<section id="demo" style="background: #ff5a36; color: #07080e"><div style="${W}; padding-top: 120px; padding-bottom: 120px">${head(['Pruébela sin dar sus datos', 'Try it without giving your details'])}<p style="margin: 30px 0 36px; max-width: 46ch; font-size: 21px; line-height: 1.45">${P(['La demostración corre en su navegador con una entidad inventada. No pide registro.', 'The demo runs in your browser with an invented institution. No sign-up needed.'])}</p>${demo}</div></section>`;
    const opt = (xs) => `<option value="">${P(['Elija una opción', 'Choose an option'])}</option>${xs.map((x) => `<option>${P(x)}</option>`).join('')}`;
    const sectors = [...SECTORS.map((s) => s.name), ['Hotel', 'Hotel'], ['Contable, legal o notaría', 'Accounting, legal or notary'], ['Comercio', 'Retail'], ['Agroexportación', 'Agro-export'], ['Otro', 'Other']];
    const sizes = [['Hasta 25 personas', 'Up to 25 people'], ['De 26 a 100', '26 to 100'], ['De 101 a 500', '101 to 500'], ['Más de 500', 'More than 500']];
    const link = (href, x) => `<a href="${href}" style="color: #07080e; font-size: 20px; font-weight: 560; text-underline-offset: 5px">${x}</a>`;
    const direct = [has.whatsapp ? link(`https://wa.me/${phone}`, P(['Escribir por WhatsApp', 'Write on WhatsApp'])) : '', has.email ? link(`mailto:${esc(C.CONTACT_EMAIL)}`, esc(C.CONTACT_EMAIL)) : ''].filter(Boolean).join('');
    return `<section id="demo" style="background: #ff5a36; color: #07080e"><div style="${W}; padding-top: 120px; padding-bottom: 120px">${head(['Cuéntenos qué cuida', 'Tell us what you look after'])}<div style="display: flex; flex-wrap: wrap; gap: 50px 90px; margin-top: 56px"><form class="form" data-lead method="post" action="${has.endpoint ? '/contacto' : '#demo'}" style="flex: 2 1 520px; min-width: 0" data-to="${has.endpoint ? 'server' : has.whatsapp ? 'whatsapp' : 'email'}" data-phone="${phone}" data-email="${esc(C.CONTACT_EMAIL)}"><label><span>${P(['Su nombre', 'Your name'])}</span><input name="nombre" autocomplete="name" required maxlength="80"></label><label><span>${P(['Correo o teléfono', 'Email or phone'])}</span><input name="contacto" autocomplete="email" required maxlength="120"></label><label><span>${P(['Rubro', 'Sector'])}</span><select name="rubro" required>${opt(sectors)}</select></label><label><span>${P(['Tamaño', 'Size'])}</span><select name="tamano" required>${opt(sizes)}</select></label><label class="hp" aria-hidden="true"><span>Web</span><input name="web" tabindex="-1" autocomplete="off"></label><label class="ck"><input type="checkbox" name="acepto" value="si" required><span>${P(['Acepto que usen estos datos solo para responder a este pedido.', 'I agree to these details being used only to answer this request.'])} <a href="privacidad.html" style="color: #07080e">${P(['Aviso de privacidad', 'Privacy notice'])}</a></span></label><button class="bt" type="submit" style="--h: #ffffff; --t: #07080e; display: inline-flex; align-items: center; gap: 14px; min-height: 56px; padding: 0 26px; border-radius: 4px; background: #07080e; color: #ffffff; font-size: 17px; font-weight: 600">${has.endpoint ? P(['Enviar', 'Send']) : has.whatsapp ? P(['Continuar en WhatsApp', 'Continue on WhatsApp']) : P(['Continuar en mi correo', 'Continue in my email'])}${logo}</button><p data-said role="status" style="grid-column: 1 / -1; margin: 0; font-size: 18px; font-weight: 560"></p></form><div style="flex: 1 1 260px; display: grid; gap: 18px; align-content: start"><p style="margin: 0; max-width: 34ch; font-size: 19px; line-height: 1.5">${has.endpoint ? P(['También puede escribirnos directo.', 'You can also write to us directly.']) : P(['El formulario no guarda nada en este sitio: abre un mensaje listo para que usted lo revise y lo envíe.', 'The form stores nothing on this site: it opens a ready message for you to review and send.'])}</p>${direct}</div></div></div></section>`;
  },
  header: () => read('parts/header.html'), 'header-light': () => read('parts/header-light.html'), footer: () => read('parts/footer.html'),
};
const CTA = () => `<a class="bt" href="${has.contact ? 'index.html#demo' : 'consola.html'}" style="--h: #ffffff; --t: #07080e; display: inline-flex; align-items: center; gap: 14px; min-height: 56px; padding: 0 26px; border-radius: 4px; background: #ff5a36; color: #07080e; font-size: 17px; font-weight: 600; text-decoration: none">${has.contact ? P(['Pedir una demo', 'Request a demo']) : P(['Abrir la demostración', 'Open the demo'])}${logo}</a>`;

/* One template for every sector page. */
const sector = (s) => ({ name: s.slug, meta: { title: pair([`${s.name[0]} | Muralla`, `${s.name[1]} | Muralla`]), description: pair(s.short), css: 'site', js: 'mapa', kind: 'page' }, body: `<div ref="{{ setRoot }}" style="background: #07080e; color: #ffffff; font-family: 'Host Grotesk', system-ui, sans-serif; -webkit-font-smoothing: antialiased; overflow: hidden"><!--part header--><main id="contenido">
<section><div style="${W}; padding-top: clamp(30px, 5vw, 70px)"><p style="margin: 0 0 22px; font-size: 19px; color: #c6cbdc">${P(s.name)}</p><h1 style="margin: 0; font-size: clamp(46px, 8.6vw, 132px); line-height: 0.92; font-weight: 570; letter-spacing: -0.05em; text-wrap: balance; max-width: 12ch">${P(s.title)}</h1><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 26px 44px; margin-top: 38px">${CTA()}<p style="margin: 0; max-width: 52ch; font-size: 20px; line-height: 1.45">${P(s.lead)}</p></div></div>
<div data-view="Relief" height="min(680px, 128vw)" head="70" theme="night" labels="si" idle="si" tilt="1" zoom="1" lift="1.8" shield="si" rate="320" blocks="24" tags="si" breach="${s.hot}" names="${P0(s.names)}"></div>
<p style="${W}; padding-bottom: 60px; font-size: 18px; line-height: 1.45">${P(['Simulación con nombres de ejemplo. El bloque en coral es un sistema del que alguien está descargando datos.', 'Simulation with example names. The block in coral is a system someone is downloading data from.'])}</p></section>
<section style="background: #eef0f7; color: #07080e"><div style="${W}; padding-top: 110px; padding-bottom: 110px"><h2 class="up" style="${H2}; max-width: 12ch; margin-bottom: 56px">${P(['Lo que está en juego', 'What is at stake'])}</h2><dl style="margin: 0">${s.data.map(([k, t]) => `<div style="display: flex; flex-wrap: wrap; gap: 10px 60px; padding: 28px 0; border-top: 1px solid #c9cede"><dt style="flex: 1 1 320px; font-size: clamp(26px, 2.8vw, 38px); line-height: 1.08; font-weight: 560; letter-spacing: -0.03em">${P(k)}</dt><dd style="flex: 1 1 420px; margin: 0; max-width: 54ch; font-size: 19px; line-height: 1.5">${P(t)}</dd></div>`).join('')}</dl></div></section>
<section style="background: #2f4dff; color: #ffffff"><div style="${W}; padding-top: 120px; padding-bottom: 120px"><h2 class="up" style="margin: 0; font-size: clamp(38px, 5.6vw, 84px); line-height: 1; font-weight: 560; letter-spacing: -0.04em; text-wrap: balance; max-width: 19ch">${P(s.ask)}</h2><p style="margin: 40px 0 0; max-width: 62ch; font-size: 20px; line-height: 1.5">${P(s.note)}</p><p style="margin: 18px 0 0; font-size: 15px"><span>${P(['Fuente:', 'Source:'])}</span> <a href="${s.law}" style="color: inherit; text-underline-offset: 4px">${P(['D.S. 016-2024-JUS, artículo 34', 'D.S. 016-2024-JUS, article 34'])}</a></p></div></section>
<section style="background: #ffffff; color: #07080e"><div style="${W}; padding-top: 120px; padding-bottom: 120px; display: flex; flex-wrap: wrap; gap: 48px 90px"><div style="flex: 1 1 320px"><h2 class="up" style="${H2}; max-width: 9ch">${P(['Qué revisa el diagnóstico', 'What the diagnostic checks'])}</h2><p style="margin: 28px 0 0; max-width: 36ch; font-size: 18px; line-height: 1.5">${P(['No es una prueba de intrusión ni una certificación. Es una lista corta de lo que conviene arreglar primero.', 'It is not a penetration test or a certification. It is a short list of what to fix first.'])}</p></div><ul style="flex: 2 1 520px; min-width: 0; margin: 0; padding: 0; list-style: none">${s.checks.map((c) => `<li style="padding: 24px 0; border-top: 1px solid #c9cede; font-size: clamp(21px, 1.9vw, 26px); line-height: 1.3; font-weight: 500; letter-spacing: -0.015em">${P(c)}</li>`).join('')}</ul></div></section>
${PART.contact()}</main><!--part footer--></div>` });
const P0 = (s) => { for (const n of s.split('|')) if (n && !EN[n] && !SAME.has(n)) say(`sector map: no English for "${n}"`); return esc(s); };

const legal = (l) => {
  const title = pair(l.title);
  const text = reviewed && ['es', 'en'].every((g) => existsSync(join(src, 'legal', `${l.slug}.${g}.html`)));
  if (reviewed && !text) say(`legal: LEGAL_REVIEWED_BY is set but src/legal/${l.slug}.es.html or .en.html is missing`);
  return { name: l.slug, noindex: !reviewed, own: text ? (g) => read(`legal/${l.slug}.${g}.html`) : null, meta: { title: pair([`${l.title[0]} | Muralla`, `${l.title[1]} | Muralla`]), description: '', css: 'site', kind: 'page' }, body: `<div style="background: #ffffff; color: #07080e; font-family: 'Host Grotesk', system-ui, sans-serif; -webkit-font-smoothing: antialiased; overflow: hidden"><!--part header--><main id="contenido"><div style="background: #07080e; color: #ffffff"><div style="${W}; padding-top: 40px; padding-bottom: 72px"><h1 style="margin: 0; font-size: clamp(46px, 7.6vw, 116px); line-height: 0.94; font-weight: 560; letter-spacing: -0.045em; text-wrap: balance; max-width: 13ch">${esc(title)}</h1></div></div><div style="${W}; padding-top: 70px; padding-bottom: 120px">${text ? '<!--own-->' : `<p style="margin: 0; max-width: 46ch; font-size: clamp(24px, 2.6vw, 34px); line-height: 1.25; font-weight: 540; letter-spacing: -0.02em">${P(['Pendiente de revisión legal. Este documento todavía no existe y esta página no lo reemplaza.', 'Pending legal review. This document does not exist yet and this page does not replace it.'])}</p><h2 style="margin: 56px 0 10px; font-size: 26px; font-weight: 560; letter-spacing: -0.02em">${P(['Lo que va a cubrir', 'What it will cover'])}</h2><ul style="margin: 0; padding: 0; list-style: none; max-width: 70ch">${l.covers.map((c) => `<li style="padding: 16px 0; border-bottom: 1px solid #c9cede; font-size: 19px; line-height: 1.45">${P(c)}</li>`).join('')}</ul><h2 style="margin: 56px 0 10px; font-size: 26px; font-weight: 560; letter-spacing: -0.02em">${P(['Lo que ya es un hecho', 'What is already a fact'])}</h2><p style="margin: 0; max-width: 62ch; font-size: 19px; line-height: 1.5">${P(l.fact)}</p>`}</div></main><!--part footer--></div>` };
};

const fill = (html, lang, page) => {
  let s = html;
  for (let i = 0; i < 4; i++) s = s.replace(/<!--part ([\w-]+)-->/g, (_, n) => { if (!PART[n]) throw new Error(`no part ${n}`); return PART[n](); });
  s = s.replace(/<!--if (!?)(\w+)-->([\s\S]*?)<!--\/if-->/g, (_, no, k, body) => { if (!(k in has)) throw new Error(`no condition ${k}`); return has[k] !== Boolean(no) ? body : ''; });
  s = s.replace(/<!--lang( light)?-->/g, (_, light) => `<div class="lng" role="group" aria-label="Idioma"${light ? ' style="--lb: rgba(7,8,14,.14); --lc: #07080e"' : ''}><a href="${lang === 'en' ? '../' : ''}${page}.html" lang="es" hreflang="es" aria-label="ES, español"${lang === 'es' ? ' aria-current="true"' : ''}>ES</a><a href="${lang === 'es' ? 'en/' : ''}${page}.html" lang="en" hreflang="en" aria-label="EN, English"${lang === 'en' ? ' aria-current="true"' : ''}>EN</a></div>`);
  return s.replace(/\[\[(\w+)\]\]/g, (_, k) => { if (!C[k]) say(`placeholder ${k} would reach a visitor on ${page}`); return esc(C[k] ?? ''); });
};

/* ---- Drawing a page without a browser ---- */
function draw(page, html, lang) {
  const win = { addEventListener() {}, dispatchEvent() {}, MURALLA_EN: lang === 'en' ? EN : undefined };
  const ctx = vm.createContext({ window: win, document: { documentElement: { lang }, createElement: () => ({}), getElementById: () => ({ innerHTML: '' }) }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, Event: class {}, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: true }), performance, console, TextEncoder, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {} });
  const views = {};
  win.Muralla = { View: vm.runInContext('(class { constructor(p){this.props=p;this.state={}} setState(n){this.state={...this.state,...n}} forceUpdate(){} renderVals(){return {}} })', ctx), view(n, t, make) { views[n] = { kids: parse(t), make }; }, page(make) { views.page = { make }; } };
  ctx.Muralla = win.Muralla;
  vm.runInContext(read('js/core.js'), ctx);
  // L(spanish, english) chooses a text inside the scripts; remember what it returned so it is not reported as untranslated.
  const chosen = new Set(), L0 = win.Muralla.L; win.Muralla.L = (a, b) => { const v = L0(a, b); if (typeof v === 'string' && v.trim()) chosen.add(v.trim()); return v; }; page.chosen = chosen;
  vm.runInContext(read('js/map.js'), ctx); if (page.js) vm.runInContext(read(`js/pages/${page.js}.js`), ctx);
  const val = (expr, scope) => { const key = expr.trim(); return key === 'true' ? true : key === 'false' ? false : key.split('.').reduce((o, p) => (o == null ? o : o[p]), scope); };
  const hole = (text, scope) => text.replace(/\{\{([^}]*)\}\}/g, (_, e) => val(e, scope) ?? '');
  const tr = (s, where) => (lang !== 'en' || [...page.chosen].some((c) => s.includes(c)) ? s : word(s, where));
  const go = (kids, scope) => kids.map((n) => {
    if (n.text !== undefined) return esc(tr(plain(n.text).replace(/\{\{([^}]*)\}\}/g, (_, e) => val(e, scope) ?? ''), page.name)).replace(/&quot;/g, '"');
    const at = Object.fromEntries(n.attrs);
    if (at['data-each']) return (val(at['data-each'], scope) || []).map((it) => go(n.kids, { ...scope, [at['data-as']]: it })).join('');
    if (at['data-if']) return val(at['data-if'], scope) ? go(n.kids, scope) : '';
    if (at['data-view']) { const v = views[at['data-view']], it = new (v.make(win.Muralla))(Object.fromEntries(n.attrs.filter(([k]) => k !== 'data-view').map(([k, x]) => [k, hole(plain(x), scope)]))); return `<div>${go(v.kids, it.renderVals())}</div>`; }
    const attrs = n.attrs.map(([k, x]) => {
      if (x === undefined) return ` ${k}`;
      if (k === 'ref' || k.startsWith('data-on')) return '';
      const only = x.match(/^\s*\{\{([^}]*)\}\}\s*$/); let v = only ? val(only[1], scope) : hole(plain(x), scope);
      if (['checked', 'disabled', 'selected'].includes(k)) return v && v !== 'false' ? ` ${k}` : '';
      if (v === null || v === undefined) return '';
      if (['aria-label', 'title', 'placeholder', 'alt'].includes(k) && n.tag !== 'a' || (k === 'aria-label' && !/^(ES|EN), /.test(v))) v = tr(String(v), page.name);
      return ` ${k}="${esc(v)}"`;
    }).join('');
    if (n.closed) return `<${n.tag}${attrs}/>`;
    return VOID.has(n.tag) ? `<${n.tag}${attrs}>` : `<${n.tag}${attrs}>${go(n.kids, scope)}</${n.tag}>`;
  }).join('');
  const it = views.page ? new (views.page.make(win.Muralla))({}) : null;
  return go(parse(html), it ? it.renderVals() : {});
}

/* ---- Pages ---- */
const pages = readdirSync(join(src, 'pages')).filter((f) => f.endsWith('.html')).map((f) => { const s = read(`pages/${f}`); return { name: f.slice(0, -5), meta: JSON.parse(s.slice(4, s.indexOf('-->'))), body: s.slice(s.indexOf('-->') + 4) }; });
pages.push(...SECTORS.map(sector), ...LEGAL.map(legal));
rmSync(out, { recursive: true, force: true });
for (const d of ['css', 'js/pages', 'js/en', 'fonts', 'en']) mkdirSync(join(out, d), { recursive: true });
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const address = (p, lang) => `${url}/${lang === 'en' ? 'en/' : ''}${p === 'index' ? '' : `${p}.html`}`;
const write = (f, s) => writeFileSync(join(out, f), s), seen = [];
for (const p of pages) {
  const demo = p.meta.kind === 'demo';
  for (const lang of ['es', 'en']) {
    const up = lang === 'en' ? '../' : '', t = (s) => (lang === 'en' && s ? word(s, p.name) : s);
    const html = fill(p.body, lang, p.name), alive = /data-on|data-view/.test(html);
    let body = draw({ name: p.name, js: p.meta.js }, html, lang); if (p.own) body = body.replace(/(<div style="[^"]*padding-bottom: 120px">)(<\/div><\/main>)/, (_, a, b) => a + p.own(lang) + b);
    const title = t(p.meta.title), desc = t(p.meta.description), hide = demo || p.noindex;
    const org = { '@type': 'Organization', name: C.COMPANY_NAME || 'Muralla', ...(url && { url: `${url}/` }), ...(has.email && { email: C.CONTACT_EMAIL }) };
    const facts = p.name === 'index' ? [{ '@context': 'https://schema.org', '@graph': [org, { '@type': 'WebSite', name: 'Muralla', inLanguage: [lang === 'en' ? 'en' : 'es-PE'], ...(url && { url: address('index', lang) }) }] }]
      : p.meta.kind === 'article' ? [{ '@context': 'https://schema.org', '@type': 'Article', headline: title.replace(' | Muralla', ''), description: desc, datePublished: p.meta.date, inLanguage: lang === 'en' ? 'en' : 'es-PE', author: { '@type': 'Organization', name: 'Muralla' }, ...(url && { mainEntityOfPage: address(p.name, lang), image: `${url}/og.png` }) }]
        : SECTORS.some((s) => s.slug === p.name) ? [{ '@context': 'https://schema.org', '@type': 'Service', name: title, description: desc, provider: org, areaServed: 'PE' }] : [];
    let en = '';
    if (alive && lang === 'en') { const hay = html + (p.meta.js ? read(`js/pages/${p.meta.js}.js`) : '') + read('js/map.js') + read('js/core.js'); en = `<script src="../js/en/${p.name}.js"></script>\n`; write(`js/en/${p.name}.js`, `window.MURALLA_EN = ${JSON.stringify(Object.fromEntries(Object.entries(EN).filter(([k]) => hay.includes(k) || hay.includes(esc(k)) || hay.includes(k.replace(/'/g, "\\'")))), null, 0)};\n`); }
    const lead = html.includes('data-lead');
    write(`${lang === 'en' ? 'en/' : ''}${p.name}.html`, `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${hide ? '<meta name="robots" content="noindex">\n' : ''}${desc ? `<meta name="description" content="${esc(desc)}">\n<meta property="og:title" content="${esc(title)}">\n<meta property="og:description" content="${esc(desc)}">\n<meta property="og:type" content="${p.meta.kind === 'article' ? 'article' : 'website'}">\n<meta property="og:site_name" content="Muralla">\n<meta property="og:locale" content="${lang === 'en' ? 'en_US' : 'es_PE'}">\n` : ''}${url && !hide ? `<link rel="canonical" href="${address(p.name, lang)}">\n<link rel="alternate" hreflang="es" href="${address(p.name, 'es')}">\n<link rel="alternate" hreflang="en" href="${address(p.name, 'en')}">\n<link rel="alternate" hreflang="x-default" href="${address(p.name, 'es')}">\n<meta property="og:url" content="${address(p.name, lang)}">\n<meta property="og:image" content="${url}/og.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">\n` : ''}<meta name="theme-color" content="#07080e">
<link rel="icon" href="${up}icon.svg" type="image/svg+xml">
<link rel="preload" href="${up}fonts/host-grotesk.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${up}css/base.css">
<link rel="stylesheet" href="${up}css/${p.meta.css}.css">
${facts.map(ld).join('\n')}
</head>
<body>
<a class="skip" href="#contenido">${lang === 'en' ? 'Skip to the content' : 'Ir al contenido'}</a>
<div id="app">${body}</div>
${alive ? `<template id="page">\n${html.replace(/<!--[\s\S]*?-->/g, '').trim()}\n</template>\n${en}<script src="${up}js/view.js"></script>\n<script src="${up}js/core.js"></script>\n${html.includes('data-view="Relief"') ? `<script src="${up}js/map.js"></script>\n` : ''}<script src="${up}js/pages/${p.meta.js}.js"></script>\n` : ''}${lead ? `<script src="${up}js/lead.js"></script>\n` : ''}${C.ANALYTICS_SRC && !demo ? `<script src="${up}js/consent.js" data-src="${esc(C.ANALYTICS_SRC)}"></script>\n` : ''}</body>
</html>
`.replace(/\n\n+/g, '\n'));
    const visible = plain(body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '\n')); seen.push([`${lang}/${p.name}`, visible]);
    for (const c of badClaims(visible)) say(`${lang}/${p.name}: claim needs changing: "${c}"`);
    for (const c of visible.match(/\{\{|\[\[|undefined|\[SU |\bNaN\b/g) || []) say(`${lang}/${p.name}: leftover "${c}"`);
  }
}
/* Texts that only appear after a click live in the scripts: check those too. */
for (const f of ['core.js', 'map.js', ...readdirSync(join(src, 'js/pages')).map((x) => `pages/${x}`)]) {
  const s = read(`js/${f}`).replace(/\bL\((['`])(?:(?!\1)[^\\]|\\.)*\1, (['`])(?:(?!\2)[^\\]|\\.)*\2\)/g, 'L()');
  for (const [, a, b] of s.matchAll(/'((?:[^'\\\n]|\\.)*)'|`([^`$]*)`/g)) {
    const k = (a ?? b).replace(/\\'/g, "'").trim(); if (!/[{}=;]/.test(k)) for (const c of badClaims(k)) say(`js/${f}: claim needs changing: "${c}"`);
    if (/^[A-ZÁÉÍÓÚÑ¿¡][^<>{}=;]*[a-záéíóúñ]{3}[^<>{}=;]* [a-záéíóúñ]{2}/.test(k) && !Object.hasOwn(EN, k) && !SAME.has(k) && !s.includes(`, '${a}')`)) say(`js/${f}: no English for "${k.slice(0, 110)}"`); else if (Object.hasOwn(EN, k)) used.add(k);
  }
}
for (const [k, v] of Object.entries(EN)) for (const c of badClaims(v)) if (seen.some(([, t]) => t.includes(v)) || used.has(k)) say(`English text: claim needs changing: "${c}"`);

for (const f of ['base', 'site', 'console']) write(`css/${f}.css`, read(`css/${f}.css`));
for (const f of ['view', 'core', 'map', 'lead', ...(C.ANALYTICS_SRC ? ['consent'] : [])]) write(`js/${f}.js`, read(`js/${f}.js`));
cpSync(join(src, 'js/pages'), join(out, 'js/pages'), { recursive: true }); cpSync(join(src, 'fonts'), join(out, 'fonts'), { recursive: true }); cpSync(join(src, 'icon.svg'), join(out, 'icon.svg')); if (existsSync(join(src, 'og.png'))) cpSync(join(src, 'og.png'), join(out, 'og.png'));
write('404.html', read('404.html'));
const open = pages.filter((p) => p.meta.kind !== 'demo' && !p.noindex);
write('robots.txt', `User-agent: *\nAllow: /\n${url ? `Sitemap: ${url}/sitemap.xml\n` : ''}`);
if (url) write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${open.flatMap((p) => ['es', 'en'].map((g) => `<url><loc>${address(p.name, g)}</loc><xhtml:link rel="alternate" hreflang="es" href="${address(p.name, 'es')}"/><xhtml:link rel="alternate" hreflang="en" href="${address(p.name, 'en')}"/></url>`)).join('\n')}\n</urlset>\n`);
// The server reads this one; it is not a public file.
writeFileSync(`${out}.headers.json`, JSON.stringify({ 'content-security-policy': `default-src 'none'; script-src 'self'${C.ANALYTICS_HOST ? ` ${C.ANALYTICS_HOST}` : ''}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'${C.ANALYTICS_HOST ? ` ${C.ANALYTICS_HOST}` : ''}; base-uri 'none'; form-action 'self'; frame-ancestors 'none'` }, null, 2));

const bad = [...new Set(problems)];
if (bad.length) { rmSync(out, { recursive: true, force: true }); console.error(`Not built. ${bad.length} to fix:\n- ${bad.join('\n- ')}`); process.exit(1); }
if (process.argv.includes('--unused')) console.log(JSON.stringify(Object.keys(EN).filter((k) => !used.has(k) && !seen.some(([, t]) => t.includes(k)))));
const empty = Object.keys(C).filter((k) => !C[k]);
console.log(`Built ${pages.length} pages in two languages in ${out}`);
if (empty.length) console.log(`Still empty in config.json, so these parts stay hidden: ${empty.join(', ')}`);
