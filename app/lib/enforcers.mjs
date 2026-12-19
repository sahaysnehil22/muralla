import { readFileSync } from 'node:fs';
import { call } from './net.mjs';

/* The systems that can refuse traffic. Muralla only asks them; it never sits in the path of the traffic.
   Requests follow the published sources of CrowdSec 1.8.2 (Local API) and Wazuh 4.14.1 (server API).
   Each one: { max, undo, check(), block(ip, seconds, note) => { ref, until }, unblock(ip, ref) }. Both end a block on their own, even if Muralla is off. */
export const SCENARIO = 'muralla/incidente';
const parse = (t) => { try { return JSON.parse(t); } catch { throw new Error('bad_answer'); } };
const short = (e) => Object.assign(new Error(e.status === 401 || e.status === 403 ? 'refused_login' : String(e.message || 'error').slice(0, 60)), { status: e.status, maybe: e.maybe });

function crowdsec({ url, machine, password, ca }, now) {
  const opt = { allow: [new URL(url).hostname.replace(/^\[|\]$/g, '')], ca: ca ? readFileSync(ca) : undefined };
  const ask = (path, o = {}) => call(`${url}/v1${path}`, { ...opt, ...o, headers: { 'content-type': 'application/json', ...o.headers } });
  const login = async () => { const r = parse((await ask('/watchers/login', { method: 'POST', body: JSON.stringify({ machine_id: machine, password, scenarios: [SCENARIO] }) })).text); if (!r.token) throw new Error('bad_answer'); return { authorization: 'Bearer ' + r.token }; };
  return {
    name: 'crowdsec', max: 1440 * 60, undo: true,
    async check() { try { await login(); } catch (e) { throw short(e); } },
    async block(ip, seconds, note) {
      try {
        const auth = await login(), at = new Date(now()).toISOString();
        // The same fields `cscli decisions add` sends. Origin "cscli" makes it a manual decision, which CrowdSec does not share with its network unless the client turns that on.
        const alert = { capacity: 0, events: [], events_count: 1, leakspeed: '0', message: note, remediation: true, scenario: SCENARIO, scenario_hash: '', scenario_version: '', simulated: false, start_at: at, stop_at: at, created_at: at, source: { scope: 'Ip', value: ip, ip }, decisions: [{ duration: `${seconds}s`, origin: 'cscli', scenario: SCENARIO, scope: 'Ip', type: 'ban', value: ip }] };
        const ids = parse((await ask('/alerts', { method: 'POST', headers: auth, body: JSON.stringify([alert]) })).text);
        if (!Array.isArray(ids) || !ids.length) throw new Error('allowlisted'); // CrowdSec's own list of addresses never to block
        // Ask back: the order only counts if CrowdSec says it is holding it.
        const seen = parse((await ask('/alerts/' + encodeURIComponent(ids[0]), { headers: auth })).text);
        if (!seen.decisions?.some((d) => d.value === ip && d.type === 'ban' && !String(d.duration).startsWith('-'))) throw Object.assign(new Error('not_held'), { maybe: true });
        return { ref: String(ids[0]), until: now() + seconds * 1000 };
      } catch (e) { throw short(e); }
    },
    async unblock(ip) { try { await ask(`/decisions?${new URLSearchParams({ ip, scenario: SCENARIO })}`, { method: 'DELETE', headers: await login() }); } catch (e) { throw short(e); } },
  };
}
function wazuh({ url, user, password, ca, agents, seconds }, now) {
  const opt = { allow: [new URL(url).hostname.replace(/^\[|\]$/g, '')], ca: ca ? readFileSync(ca) : undefined };
  const login = async () => { const t = (await call(`${url}/security/user/authenticate?raw=true`, { ...opt, method: 'POST', headers: { authorization: 'Basic ' + Buffer.from(`${user}:${password}`).toString('base64') } })).text.trim(); if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(t)) throw new Error('bad_answer'); return { authorization: 'Bearer ' + t }; };
  return {
    // The agent ends the block by itself after the time written in ossec.conf. The API has no order to end it sooner.
    name: 'wazuh', max: seconds, fixed: seconds, undo: false,
    async check() { try { await login(); } catch (e) { throw short(e); } },
    async block(ip) {
      try {
        const r = parse((await call(`${url}/active-response?agents_list=${agents.join(',')}`, { ...opt, method: 'PUT', headers: { 'content-type': 'application/json', ...(await login()) }, body: JSON.stringify({ command: `firewall-drop${seconds}`, arguments: [], alert: { data: { srcip: ip } } }) })).text), got = r.data?.affected_items || [];
        if (!got.length) throw new Error(r.data?.failed_items?.[0]?.error?.code ? 'wazuh_' + r.data.failed_items[0].error.code : 'no_agent');
        return { ref: got.join(','), until: now() + seconds * 1000, some: got.length < agents.length ? `${got.length}/${agents.length}` : null };
      } catch (e) { throw short(e); }
    },
  };
}
export const openEnforcers = (cfg, now = Date.now) => [cfg.crowdsec && crowdsec(cfg.crowdsec, now), cfg.wazuh && wazuh(cfg.wazuh, now)].filter(Boolean);
