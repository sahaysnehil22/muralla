// npm test: everything that can be checked on this machine, one line per part. No packages needed.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)), node = process.execPath, tests = (d) => readdirSync(join(root, d)).filter((f) => f.endsWith('.test.mjs')).map((f) => join(root, d, f));
const parts = [
  ['Claims in code, copy and documents', ['tools/claims.mjs']],
  ['Website build', ['site/build.mjs']],
  ['Website', ['--test', '--test-timeout=60000', ...tests('site/tests')]],
  ['Console', ['--disable-warning=ExperimentalWarning', '--test', '--test-timeout=60000', ...tests('app/tests')]],
  ['Install, attack, backup, loss and restore', ['tools/smoke.mjs']],
];
let bad = 0;
for (const [name, args] of parts) {
  const t = Date.now(), r = spawnSync(node, args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }), out = r.stdout + r.stderr, n = out.match(/^(?:#|ℹ) pass (\d+)/m);
  console.log(`${r.status ? 'FAILED' : 'ok    '}  ${name}${n ? `: ${n[1]} tests` : ''} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  if (r.status) { bad++; console.log(out.split('\n').filter((l) => !/^\s*(ok|#|✔|duration)/.test(l)).slice(0, 60).map((l) => `        ${l.slice(0, 300)}`).join('\n')); }
}
console.log(bad ? `\n${bad} parts failed.` : '\nAll parts passed.'); process.exit(bad ? 1 : 0);
