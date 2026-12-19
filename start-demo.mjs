// Builds the website and starts it together with the working console, in demo mode, on this computer only.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major !== 22 || minor < 13) { console.error(`Muralla is tested with Node 22 (22.13 or newer). You have ${process.versions.node}. Get Node 22 LTS from https://nodejs.org`); process.exit(1); }
const here = (f) => fileURLToPath(new URL(f, import.meta.url)), site = process.env.SITE_PORT || '3000', app = process.env.APP_PORT || '8080', data = process.env.DEMO_DATA || here('demo-data');
const b = spawnSync(process.execPath, [here('site/build.mjs')], { encoding: 'utf8' }); if (b.status) { console.error(b.stderr); process.exit(1); }
// The password is made up on the first start and kept beside the demo data, so none is written in the code.
mkdirSync(data, { recursive: true, mode: 0o700 }); const f = `${data}/demo-password.txt`; if (!existsSync(f)) writeFileSync(f, `demo-${randomBytes(6).toString('hex')}\n`, { mode: 0o600 }); const password = readFileSync(f, 'utf8').trim();
const clean = Object.fromEntries(['PATH', 'HOME', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
const run = (file, env) => spawn(process.execPath, ['--disable-warning=ExperimentalWarning', here(file)], { env: { ...clean, ...env }, stdio: ['ignore', 'ignore', 'inherit'] });
const kids = [run('site/serve.mjs', { PORT: site }), run('app/server.mjs', { PORT: app, DEMO: '1', ADMIN_PASSWORD: password, DATA_DIR: data, SITE_URL: `http://127.0.0.1:${site}` })];
const stop = (code = 0) => { kids.forEach((k) => k.kill()); process.exit(code); };
kids.forEach((k) => k.on('exit', (c) => { console.error(`One part stopped. Is port ${site} or ${app} already in use?`); stop(c || 1); }));
process.on('SIGINT', () => stop()); process.on('SIGTERM', () => stop());
console.log(`
  Website          http://127.0.0.1:${site}
  Working console  http://127.0.0.1:${app}
                   demo@muralla.test  /  ${password}

  Everything in it is invented. It only answers on this computer.
  Press Ctrl+C to stop. Delete the demo-data folder to start from zero.
`);
