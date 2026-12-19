import { Http, SEV, int } from './util.mjs';

/* Each threshold: [safe default, lowest allowed, highest allowed]. */
export const LIMITS = {
  fails: [10, 3, 100], failsMin: [10, 1, 120], failsDay: [20, 5, 500], sprayAccounts: [8, 3, 200],
  export: [1000, 1, 1e7], exportHour: [1500, 1, 1e7], exportDay: [3000, 1, 1e8], nearCount: [3, 2, 50], nearPercent: [50, 10, 95],
  files: [40, 5, 10000], filesHour: [200, 10, 100000], wipe: [30, 5, 10000], dormantDays: [60, 7, 720], level: [12, 7, 16], workFrom: [7, 0, 23], workTo: [20, 1, 24],
};
/* Starting points by sector, to be adjusted with the client during the alert-only weeks. */
export const SECTORS = {
  finance: { es: 'Cajas, financieras y cooperativas', en: 'Savings banks, lenders and cooperatives', sbs: true, t: {} },
  clinic: { es: 'Clínicas y laboratorios', en: 'Clinics and laboratories', t: { export: 200, exportHour: 300, exportDay: 800, workFrom: 6, workTo: 22 } },
  institute: { es: 'Institutos y academias', en: 'Institutes and academies', t: { export: 500, exportHour: 800, exportDay: 1500, workTo: 22 } },
  realestate: { es: 'Inmobiliarias', en: 'Real-estate developers', t: { export: 300, exportHour: 450, exportDay: 1000 } },
  hotel: { es: 'Hoteles', en: 'Hotels', t: { export: 300, exportHour: 450, exportDay: 1000, workFrom: 0, workTo: 24 } },
  services: { es: 'Estudios contables, legales y notarías', en: 'Accounting, legal and notary firms', t: { export: 200, exportHour: 300, exportDay: 800 } },
  retail: { es: 'Comercio y tiendas en línea', en: 'Retail and online shops', t: { export: 1000, exportHour: 1500, exportDay: 3000, workTo: 22 } },
  agro: { es: 'Agroexportadoras', en: 'Agro-exporters', t: { export: 300, exportHour: 450, exportDay: 1000, workFrom: 5 } },
  general: { es: 'Otro rubro', en: 'Other sector', t: { export: 500, exportHour: 750, exportDay: 1500 } },
};
const base = { sector: 'general', custom: {}, tz: -300, mask: true, drillAlerts: false, quiet: { on: true, from: 21, to: 7, min: 'high' }, escalate: { critical: [10, 10, 20], high: [20, 30, 60], medium: [240], low: [] }, cap: 12, blockCap: 10, mute: [] };

export function openPolicy({ store, audit, cfg, now }) {
  const read = () => { const p = { ...base, ...JSON.parse(store.meta('policy') || '{}') }; p.t = {}; for (const [k, [d]] of Object.entries(LIMITS)) p.t[k] = p.custom[k] ?? SECTORS[p.sector].t[k] ?? d; p.sbs = !!SECTORS[p.sector].sbs; return p; };
  if (!store.meta('policy')) store.meta('policy', JSON.stringify({ sector: cfg.demo ? 'finance' : 'general' }));
  let cur = read();
  const save = (who, next, notes) => { const { t, sbs, ...raw } = next; store.tx(() => { store.meta('policy', JSON.stringify(raw)); for (const n of notes) audit.add(who, 'policy', n); }); cur = read(); return cur; };
  return {
    get: () => cur, reload: () => (cur = read()),
    update(who, b) {
      const p = structuredClone(cur), notes = [], bad = () => { throw new Http(400, 'bad_policy'); };
      if (b.sector !== undefined) { if (!Object.hasOwn(SECTORS, b.sector)) bad(); if (b.sector !== p.sector) notes.push(`sector ${p.sector} -> ${b.sector}`); p.sector = b.sector; }
      if (b.thresholds !== undefined) { if (!b.thresholds || typeof b.thresholds !== 'object') bad(); for (const [k, v] of Object.entries(b.thresholds)) { if (!Object.hasOwn(LIMITS, k)) bad(); const [, lo, hi] = LIMITS[k]; if (v === null || v === '') { if (k in p.custom) { delete p.custom[k]; notes.push(`${k} ${cur.t[k]} -> default`); } continue; } const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) bad(); if (n !== cur.t[k]) { notes.push(`${k} ${cur.t[k]} -> ${n}`); p.custom[k] = n; } } }
      if (b.quiet !== undefined) { const x = b.quiet || {}; if (!SEV.includes(x.min ?? p.quiet.min)) bad(); p.quiet = { on: !!(x.on ?? p.quiet.on), from: int(x.from, 0, 23, p.quiet.from), to: int(x.to, 0, 23, p.quiet.to), min: x.min ?? p.quiet.min }; notes.push('quiet ' + JSON.stringify(p.quiet)); }
      if (b.escalate !== undefined) { const e = {}; for (const s of SEV) { const l = b.escalate?.[s] ?? p.escalate[s]; if (!Array.isArray(l) || l.length > 6 || l.some((m) => !Number.isInteger(m) || m < 1 || m > 1440)) bad(); e[s] = l; } p.escalate = e; notes.push('escalate ' + JSON.stringify(e)); }
      if (b.cap !== undefined) { const n = Number(b.cap); if (!Number.isInteger(n) || n < 3 || n > 100) bad(); if (n !== p.cap) notes.push(`cap ${p.cap} -> ${n}`); p.cap = n; }
      if (b.blockCap !== undefined) { const n = Number(b.blockCap); if (!Number.isInteger(n) || n < 1 || n > 50) bad(); if (n !== p.blockCap) notes.push(`blockCap ${p.blockCap} -> ${n}`); p.blockCap = n; }
      for (const k of ['mask', 'drillAlerts']) if (b[k] !== undefined) { if (typeof b[k] !== 'boolean') bad(); if (b[k] !== p[k]) notes.push(`${k} ${p[k]} -> ${b[k]}`); p[k] = b[k]; }
      return save(who, p, notes);
    },
    /* A false alarm can silence one rule for one account, for 30 days at most. */
    mute(who, rule, actor) { const p = structuredClone(cur), until = now() + 30 * 864e5; p.mute = p.mute.filter((m) => m.until > now() && !(m.rule === rule && m.actor === actor)).slice(-199); p.mute.push({ rule, actor, until }); return save(who, p, [`mute ${rule} ${actor} 30d`]); },
    unmute(who, rule, actor) { const p = structuredClone(cur); p.mute = p.mute.filter((m) => !(m.rule === rule && m.actor === actor)); return save(who, p, [`unmute ${rule} ${actor}`]); },
    muted: (rule, actor) => !!actor && cur.mute.some((m) => m.rule === rule && m.actor === actor && m.until > now()),
  };
}
