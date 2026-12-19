// Finds promises the product cannot keep. Used by the website build and by `npm test`, which scans the whole project.
// Run alone: node tools/claims.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const RISKY = /bloquea\w*|frena(?:d[oa]s?|r|mos|)\b|detenid[oa]s?|deten(?:emos|er)\b|impide\w*|impedimos|\bevitamos\b|garanti[zc]\w*|\bblock(?:s|ed|ing)\b|\bblock attacks?\b|\bstops?\b|\bstopped\b|\bprevent(?:s|ed|ion|ing)?\b|guarantee\w*|24\s*[/x]\s*7|al instante|instantly|inviolable|impenetrable|unbreachable|unhackable|bank[- ]grade|grado bancario|titani(?:um|o)|\bindia(?:n)?\b|100\s*% segur\w*|fully secure|cumplimiento garantizado/giu;
// Each line is a whole sentence that uses one of those words and is true. Anything else must be reworded.
const FINE = readFileSync(new URL('./claims-fine.txt', import.meta.url), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
export function badClaims(text) {
  const found = [];
  for (const m of text.matchAll(RISKY)) {
    const near = text.slice(Math.max(0, m.index - 260), m.index + 260), at = Math.min(260, m.index);
    if (FINE.some((f) => { for (let i = near.indexOf(f); i >= 0; i = near.indexOf(f, i + 1)) if (i <= at && i + f.length >= at + m[0].length) return true; return false; })) continue;
    found.push(text.slice(Math.max(0, m.index - 50), m.index + 60).replace(/\s+/g, ' ').trim());
  }
  return found;
}
/* In program code "stop" and "blocks" are ordinary names, so only the phrases that could be promises are looked for. */
const inCode = (s) => s.replace(/\bblocks="[^"]*"/g, '').replace(/\b(?:stop(?:s|ped)?|block(?:s|ed|ing)|prevent(?:s|ed)?)\b(?! (?:the |an |all |every )?(?:attack|threat|intru|hack|ransom|breach))/gi, 'x');
/* Since 2.1 the console has a function called "Bloqueos", so the console and the guides for operators must be able to name it.
   What stays forbidden there is the promise: "Muralla blocks…" or "blocks attacks, intruders, ransomware". The website is never relaxed. */
const named = (s) => s.replace(/(Muralla\s+)?\b(bloque\w*|block(?:s|ed|ing)?)\b(?!\s+(?:\S+\s+){0,2}(?:ataque|attack|intrus|hacker|ransom|amenaza|threat|malware|virus|phishing))/giu, (m, muralla) => (muralla ? m : 'x'));
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url)), skip = new Set(['node_modules', 'dist', 'claims-fine.txt', 'SOURCES.md', 'CHANGELOG.md', 'SHA256SUMS', 'claims.mjs', 'fonts', '.git', 'licenses', 'tests', 'demo-data', 'BORRADORES']); let bad = 0, files = 0;
  const walk = (d) => { for (const n of readdirSync(d)) { if (skip.has(n)) continue; const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (['.mjs', '.js', '.html', '.json', '.md', '.txt', '.css', '.sh', ''].includes(extname(n))) { files++; const t = readFileSync(p, 'utf8'), code = /\.(mjs|js|css|html|md|sh)$/.test(n) && n !== 'text.js'; const text = code ? inCode(t) : t, own = /^(app|docs\/runbooks|docs\/plantillas)\//.test(relative(root, p).replaceAll('\\', '/')); for (const c of badClaims(own ? named(text) : text)) { bad++; console.log(`${relative(root, p)}: ${c}`); } } } };
  walk(root); console.log(`${files} files read, ${bad} claims to fix`); process.exit(bad ? 1 : 0);
}
