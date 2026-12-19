// npm run release: tests, inventory of components, checksums. Stops at the first problem.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)), at = (p) => join(root, p), json = (p) => JSON.parse(readFileSync(at(p))), sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const v = json('app/version.json').version; for (const p of ['package.json', 'app/package.json']) if (json(p).version !== v) { console.error(`${p} says ${json(p).version}, app/version.json says ${v}`); process.exit(1); }
if (!readFileSync(at('CHANGELOG.md'), 'utf8').includes(`## ${v}`)) { console.error(`CHANGELOG.md has no entry for ${v}`); process.exit(1); }
if (json('package.json').dependencies || json('package.json').devDependencies) { console.error('A package was added. Write its reason, licence and risk in docs/COMPONENTS.md and in this inventory first.'); process.exit(1); }
if (!process.argv.includes('--no-tests')) { const r = spawnSync(process.execPath, [at('tools/test-all.mjs')], { stdio: 'inherit' }); if (r.status) process.exit(1); }
const font = (name, files) => ({ type: 'file', name, licenses: [{ license: { id: 'OFL-1.1' } }], hashes: [{ alg: 'SHA-256', content: sha(at(files)) }], properties: [{ name: 'path', value: files }] });
writeFileSync(at('SBOM.json'), `${JSON.stringify({ bomFormat: 'CycloneDX', specVersion: '1.5', version: 1, metadata: { timestamp: new Date().toISOString(), component: { type: 'application', name: 'muralla', version: v } }, components: [
  { type: 'platform', name: 'Node.js', version: json('app/version.json').node, licenses: [{ license: { id: 'MIT' } }], description: 'Includes SQLite (public domain) and OpenSSL (Apache-2.0). Installed by the operator, not shipped.' },
  font('Host Grotesk', 'site/src/fonts/host-grotesk.woff2'), font('Geist Mono', 'site/src/fonts/geist-mono.woff2'), font('Host Grotesk (console)', 'app/public/host.woff2') ] }, null, 2)}\n`);
rmSync(at('SHA256SUMS'), { force: true }); const skip = new Set(['node_modules', 'demo-data', '.git', 'SHA256SUMS']), files = [];
const walk = (d) => { for (const n of readdirSync(d)) { if (skip.has(n)) continue; const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else files.push(p); } }; walk(root);
writeFileSync(at('SHA256SUMS'), files.sort().map((f) => `${sha(f)}  ${relative(root, f)}`).join('\n') + '\n'); console.log(`Muralla ${v}: SBOM.json and SHA256SUMS written for ${files.length} files.`);
