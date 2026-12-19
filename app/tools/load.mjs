// Load and soak check against a real server process. node tools/load.mjs [seconds per stage]
import { boot, wait } from '../tests/kit.mjs';
import { cpus, totalmem } from 'node:os';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const secs = Number(process.argv[2] || 20), pc = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]) : null; };
const mem = (pid) => Math.round(Number(readFileSync(`/proc/${pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)[1]) / 1024);
console.log(`Node ${process.versions.node}, ${cpus().length} processors, ${Math.round(totalmem() / 2 ** 30)} GB of memory`);
const B = await boot({ METRICS_TOKEN: 'm'.repeat(30) }); await B.login(); const S = []; for (let i = 0; i < 4; i++) S.push((await B.source('api')).token);
let id = 0; const types = ['login_ok', 'login_ok', 'login_ok', 'login_ok', 'login_failed', 'file_changed', 'alert', 'export'];
/* Accounts behave normally here: small downloads, few failures. Rules still run on every event. */
const make = (hosts) => { const t = types[Math.floor(Math.random() * types.length)], h = Math.floor(Math.random() * hosts); return { type: t, system: 'equipo-' + h, account: 'u' + Math.floor(Math.random() * hosts * 1.5), ip: `190.12.${h % 250}.${1 + (h % 200)}`, count: t === 'export' ? 1 + Math.floor(Math.random() * 20) : 0, id: 'L' + id++ }; };
async function stage(name, hosts, rate, size, operators) {
  const lat = [], ui = [], bad = []; let sent = 0, stop = false, t0 = performance.now();
  const work = async (k) => { while (!stop) { const due = t0 + (sent / rate) * 1000, now = performance.now(); if (rate !== Infinity && due > now) { await wait(Math.min(50, due - now)); continue; } sent += size; const a = performance.now(), r = await B.ingest(S[k % S.length], Array.from({ length: size }, () => make(hosts))); lat.push(performance.now() - a); if (r.code !== 202) { bad.push(r.code); if (r.code === 429) await wait(200); } } };
  const look = async () => { while (!stop) { const a = performance.now(), r = await B.call('/state'); ui.push(performance.now() - a); if (r.code !== 200) bad.push('ui' + r.code); await wait(1000); } };
  const all = [...Array.from({ length: 4 }, (_, k) => work(k)), ...Array.from({ length: operators }, look)]; await wait(secs * 1000); stop = true; await Promise.all(all); const s = (performance.now() - t0) / 1000;
  const refused = bad.filter((b) => b !== 'ui200').length * size; console.log(`${name}: ${Math.round((sent - refused) / s)} events/s taken over ${Math.round(s)} s; ingest p50 ${pc(lat, 0.5)} ms, p95 ${pc(lat, 0.95)} ms, worst ${pc(lat, 1)} ms; ${operators} operators, screen p95 ${pc(ui, 0.95)} ms; memory ${mem(B.p.pid)} MB; refused ${bad.length}`);
}
/* About 2 events per computer per minute is ordinary for a filtered Wazuh feed (level 3 and up); each stage sends 30 times that. */
for (const [hosts, rate] of [[15, 15], [40, 40], [80, 80]]) await stage(`${hosts} computers at 30x normal`, hosts, rate, 5, 3);
await stage('burst, as fast as it goes, lots of 200', 80, Infinity, 200, 5);
/* From the moment an attack is sent to the moment the incident can be read */
const det = []; for (let i = 0; i < 25; i++) { const a = performance.now(); await B.ingest(S[0], { type: 'export', system: 'Core', account: 'ladron' + i, count: 50000 }); for (;;) { const s = await B.state(); if (s.incidents.some((x) => x.actor === 'ladron' + i) || i) break; } det.push(performance.now() - a); }
console.log(`attack to visible incident: p50 ${pc(det, 0.5)} ms, worst ${pc(det, 1)} ms`);
let t = performance.now(); const audit = (await B.call('/audit')).body.check; console.log(`log check: ${audit.rows} rows in ${Math.round(performance.now() - t)} ms, ${audit.ok ? 'whole' : 'BROKEN'}`);
const db = new DatabaseSync(join(B.dir, 'muralla.db'), { readOnly: true }), n = db.prepare('SELECT count(*) n FROM events').get().n; db.close(); console.log(`stored: ${n} events, database ${Math.round(statSync(join(B.dir, 'muralla.db')).size / 2 ** 20)} MB`);
t = performance.now(); const bk = (await B.call('/backup', {})).body; console.log(`encrypted backup and restore test: ${bk.ok ? 'good' : bk.error}, ${Math.round(performance.now() - t)} ms`); t = performance.now(); await B.stop(); const C = await boot({}, B.dir); console.log(`restart with that data: ${Math.round(performance.now() - t)} ms`); await C.stop(); process.exit(0);
