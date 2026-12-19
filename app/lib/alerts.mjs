import { DAY, EMAIL, HOUR, Http, MIN, SEV, hmac, maskText, rank, str } from './util.mjs';
import { post, target } from './net.mjs';
import { sendMail } from './smtp.mjs';
import { randomBytes } from 'node:crypto';

const WAIT = [30e3, 2 * MIN, 8 * MIN, 30 * MIN, 2 * HOUR]; // then it gives up and says so
const RULE = { takeover: 'Posible cuenta tomada', guess: 'Posible cuenta tomada tras intentos lentos', spray: 'Una dirección prueba muchas cuentas', export: 'Descarga masiva', volume: 'Descargas acumuladas fuera de lo normal', trickle: 'Descargas repetidas justo debajo del límite', ransom: 'Cambios masivos de archivos', wipe: 'Borrado o renombrado masivo', dormant: 'Cuenta dormida que vuelve a entrar', supplier: 'Cuenta de proveedor fuera de horario', place: 'Ingreso desde un lugar o equipo nuevo', travel: 'Ingresos desde lugares imposibles de recorrer', privilege: 'Cuenta con más permisos', admin_new: 'Administrador nuevo', mfa_off: 'Segundo factor desactivado', backup_del: 'Copia de seguridad borrada', backup_fail: 'Copia de seguridad fallida', mail_rule: 'Reenvío de correo creado', critical: 'Alerta crítica' };
const KIND = { opened: 'Incidente nuevo', worse: 'El incidente empeoró', escalated: 'Nadie ha confirmado', contained: 'Cuenta suspendida', contain_failed: 'No se pudo suspender la cuenta', closed: 'Incidente cerrado', clock: 'Plazo de 48 horas' };
const GRADE = { low: 'baja', medium: 'media', high: 'alta', critical: 'crítica' };
const NEXT = { opened: 'Entre, confirme que lo está viendo y revise la evidencia.', worse: 'Revise la señal nueva y decida si suspende la cuenta.', escalated: 'Entre y confirme que alguien se está ocupando.', contained: 'Confirme qué datos salieron.', contain_failed: 'Suspenda la cuenta a mano ahora.', closed: 'Nada por ahora.', clock: 'Decida con su abogado u oficial de datos si corresponde notificar.' };
export const ruleName = (r) => RULE[r] || r;

export function openAlerts({ store, cfg, secrets, audit, policy, now, log, send = null }) {
  const { q } = store;
  const ready = { email: () => !!cfg.smtp.host, webhook: () => true, whatsapp: () => !!(cfg.whatsapp.phone && cfg.whatsapp.token && cfg.whatsapp.template), sms: () => !!(cfg.sms.sid && cfg.sms.token && cfg.sms.from) };
  /* Every channel has the same shape: (contact, message) => promise. A new one is added here only. */
  const providers = {
    email: (c, m) => sendMail(cfg.smtp, { to: c.address, subject: m.subject, text: m.body }),
    webhook: (c, m) => { const at = String(Math.floor(now() / 1000)), body = JSON.stringify({ id: m.k, kind: m.kind, incident: m.incident, severity: m.severity, subject: m.subject, text: m.body }); return post(c.address, body, { 'content-type': 'application/json', 'x-muralla-time': at, 'x-muralla-signature': hmac(secrets.open(c.secret, 'contact:' + c.id), at + '.' + body) }, { allow: cfg.allowHosts }); },
    // WhatsApp only lets a business start a conversation with a template it has approved: one text variable.
    whatsapp: (c, m) => post(`${cfg.whatsapp.base}/${cfg.whatsapp.phone}/messages`, JSON.stringify({ messaging_product: 'whatsapp', to: c.address.replace(/\D/g, ''), type: 'template', template: { name: cfg.whatsapp.template, language: { code: 'es' }, components: [{ type: 'body', parameters: [{ type: 'text', text: m.body.replace(/\s+/g, ' ').slice(0, 900) }] }] } }), { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.whatsapp.token }, { allow: cfg.allowHosts }),
    sms: (c, m) => post(`${cfg.sms.base}/Accounts/${encodeURIComponent(cfg.sms.sid)}/Messages.json`, new URLSearchParams({ To: c.address, From: cfg.sms.from, Body: `${m.subject}. ${m.body.split('\n').pop()}`.slice(0, 300) }).toString(), { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + Buffer.from(`${cfg.sms.sid}:${cfg.sms.token}`).toString('base64') }, { allow: cfg.allowHosts }),
  };
  const quietEnd = (sev) => { const p = policy.get().quiet, t = now(); if (!p.on || rank(sev) >= rank(p.min) || p.from === p.to) return t; const tz = policy.get().tz * MIN, l = new Date(t + tz), h = l.getUTCHours(), off = p.from < p.to ? h >= p.from && h < p.to : h >= p.from || h < p.to; if (!off) return t; const end = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate(), p.to) - tz; return end > t ? end : end + DAY; };
  const link = (id) => (cfg.url ? `${cfg.url}/${id ? '#incidente-' + id : ''}` : 'Abra la consola de Muralla desde la red de la entidad.');
  function compose(kind, i, extra) {
    const a = q('SELECT name FROM assets WHERE id=?').get(i.asset)?.name, left = i.opened + 48 * HOUR - now(), h = Math.floor(Math.abs(left) / HOUR), task = q("SELECT at,by FROM tasks WHERE incident=? AND k='anpd'").get(i.id);
    const clock = !task ? null : task.at ? 'Plazo de 48 horas: decisión ya registrada.' : left > 0 ? `Plazo de 48 horas: quedan ${h} h desde la detección, si corresponde notificar.` : `Plazo de 48 horas: pasó hace ${h} h desde la detección. Si corresponde notificar, explique la demora.`;
    return { subject: maskText(`${i.drill ? '[SIMULACRO] ' : ''}${KIND[kind]}: ${RULE[i.rule]} en ${a}`).slice(0, 160),
      body: maskText([`${cfg.org}${cfg.demo ? ' (demostración)' : ''}. Incidente ${i.id}, gravedad ${GRADE[i.severity]}.`, `Qué pasó: ${RULE[i.rule]}.${extra ? ' ' + extra : ''}`, `Sistema: ${a}.${i.actor ? ` Cuenta: ${i.actor}.` : ''}`, i.n ? `Registros en la descarga: ${i.n.toLocaleString('de-DE')}.` : null, clock, `Siguiente paso: ${NEXT[kind]}`, link(i.id)].filter(Boolean).join('\n')) };
  }
  const put = (c, key, kind, sev, m, incident = null) => {
    if (incident && q('SELECT count(*) n FROM outbox WHERE contact=? AND incident=? AND created>?').get(c.id, incident, now() - DAY).n >= policy.get().cap) { if (store.meta(`capped:${incident}:${c.id}`) === undefined) { store.meta(`capped:${incident}:${c.id}`, 1); audit.add('motor', 'alert_capped', `#${incident} ${c.name}`); } return false; }
    return q("INSERT OR IGNORE INTO outbox(k,incident,kind,contact,severity,subject,body,created,due) VALUES(?,?,?,?,?,?,?,?,?)").run(`${key}:${c.id}`, incident, kind, c.id, sev, m.subject, m.body, now(), quietEnd(sev)).changes > 0;
  };
  const people = (level, sev) => q('SELECT * FROM contacts WHERE active=1 AND level<=? ORDER BY level,id').all(level).filter((c) => rank(sev) >= rank(c.min));
  const A = {
    ready, kinds: KIND,
    fire(kind, id, { tag = '', level, extra } = {}) {
      const i = q('SELECT * FROM incidents WHERE id=?').get(id), p = policy.get();
      if (i.drill && !p.drillAlerts) return 0;
      const m = compose(kind, i, extra), lv = level || Math.max(1, i.esc + 1); let n = 0;
      for (const c of people(lv, i.severity)) if (put(c, `i${id}:${kind}:${tag}`, kind, i.severity, m, id)) n++;
      if (['opened', 'worse'].includes(kind) && !i.ack) { const step = p.escalate[i.severity][0]; if (step && !i.esc_due) q('UPDATE incidents SET esc_due=? WHERE id=?').run(Math.max(now(), quietEnd(i.severity)) + step * MIN, id); if (!n && !q('SELECT 1 x FROM contacts WHERE active=1').get()) audit.add('motor', 'alert_nobody', `#${id}`); }
      return n;
    },
    /* Trouble with Muralla itself: silent source, failed backup, broken log, attack on a sign-in. */
    system(key, sev, subject, body) {
      const m = { subject: maskText(`Muralla: ${subject}`).slice(0, 160), body: maskText(`${cfg.org}. ${body}\n${link()}`) }; let n = 0;
      for (const c of people(1, sev)) if (put(c, `s:${key}`, 'system', sev, m)) n++;
      audit.add('motor', 'system_alert', `${key}`.slice(0, 200)); log('warn', 'system alert', { key, severity: sev, queued: n }); return n;
    },
    ack(id, who) { const r = q('UPDATE incidents SET ack=?,ack_by=?,esc_due=NULL WHERE id=? AND ack IS NULL').run(now(), who, id); if (!r.changes) throw new Http(409, 'acked'); audit.add(who, 'ack', `#${id}`); for (const o of q("SELECT id FROM outbox WHERE incident=? AND kind='escalated' AND state='pending'").all(id)) q("UPDATE outbox SET state='dropped' WHERE id=?").run(o.id); },
    escalate() {
      let n = 0; const p = policy.get();
      for (const i of q('SELECT * FROM incidents WHERE closed IS NULL AND ack IS NULL AND esc_due IS NOT NULL AND esc_due<=?').all(now())) store.tx(() => {
        const steps = p.escalate[i.severity], next = i.esc + 1; q('UPDATE incidents SET esc=?,esc_due=? WHERE id=?').run(next, next < steps.length ? now() + steps[next] * MIN : null, i.id);
        A.fire('escalated', i.id, { tag: next, level: next + 1, extra: `Aviso ${next + 1}. Han pasado ${Math.round((now() - i.opened) / MIN)} minutos sin confirmación.` }); audit.add('motor', 'alert_escalate', `#${i.id} nivel ${next + 1}`); n++;
      });
      for (const i of q("SELECT i.* FROM incidents i JOIN tasks t ON t.incident=i.id WHERE t.k='anpd' AND t.at IS NULL AND i.closed IS NULL AND i.opened<?").all(now() - 24 * HOUR)) for (const h of [24, 6]) if (i.opened + 48 * HOUR - now() <= h * HOUR && !q('SELECT 1 x FROM outbox WHERE k LIKE ? LIMIT 1').get(`i${i.id}:clock:${h}:%`)) { A.fire('clock', i.id, { tag: h }); break; }
      return n;
    },
    async deliver(max = 25) {
      const list = q("SELECT * FROM outbox WHERE state='pending' AND due<=? ORDER BY CASE severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,due LIMIT ?").all(now(), max); let sent = 0;
      for (const m of list) {
        const c = q('SELECT * FROM contacts WHERE id=? AND active=1').get(m.contact);
        if (!c) { q("UPDATE outbox SET state='dropped' WHERE id=?").run(m.id); continue; }
        const last = q("SELECT count(*) n, min(sent) t FROM outbox WHERE contact=? AND state='sent' AND sent>?").get(c.id, now() - HOUR);
        if (last.n >= policy.get().cap * (m.severity === 'critical' ? 3 : 1)) { store.tx(() => { q('UPDATE outbox SET due=?,held=held+1 WHERE id=?').run(last.t + HOUR + 1000, m.id); if (!m.held) audit.add('motor', 'alert_limited', `${m.incident ? '#' + m.incident + ' ' : ''}${c.name}`); }); continue; }
        let err = null; try { if (!send && !ready[c.channel]()) throw new Error('channel_not_configured'); await (send ? send(c, m) : providers[c.channel](c, m)); } catch (e) { err = String(e.message || 'error').slice(0, 80); }
        const ref = `${m.incident ? '#' + m.incident + ' ' : ''}${m.kind} ${c.channel} ${c.name}`;
        store.tx(() => {
          if (!err) { q("UPDATE outbox SET state='sent',sent=?,tries=tries+1,error=NULL WHERE id=?").run(now(), m.id); audit.add('motor', 'alert_sent', ref); sent++; return; }
          const tries = m.tries + 1, over = tries > WAIT.length;
          q('UPDATE outbox SET tries=?,error=?,state=?,due=? WHERE id=?').run(tries, err, over ? 'failed' : 'pending', over ? m.due : now() + WAIT[tries - 1], m.id);
          audit.add('motor', over ? 'alert_lost' : 'alert_failed', `${ref} ${err} (${tries})`);
          if (m.incident && tries === 2) q('UPDATE incidents SET esc_due=? WHERE id=? AND ack IS NULL AND closed IS NULL AND esc_due>?').run(now(), m.incident, now()); // do not wait on a broken channel
        });
        if (err) log('error', 'alert not delivered', { channel: c.channel, kind: m.kind, incident: m.incident, err, try: m.tries + 1 });
      }
      return sent;
    },
    contacts: () => q('SELECT id,name,channel,address,level,min,active FROM contacts ORDER BY level,id').all().map((c) => ({ ...c, ready: ready[c.channel]() })),
    async addContact(who, b) {
      const name = str(b.name, 60), ch = b.channel, level = Number(b.level || 1), min = b.min || 'medium'; let address = str(b.address, 300);
      if (!name || !address || !['email', 'webhook', 'whatsapp', 'sms'].includes(ch) || ![1, 2, 3, 4].includes(level) || !SEV.includes(min)) throw new Http(400, 'bad_contact');
      if (ch === 'email' && !EMAIL.test(address)) throw new Http(400, 'bad_contact');
      if (['whatsapp', 'sms'].includes(ch)) { address = address.replace(/[\s()-]/g, ''); if (!/^\+[1-9]\d{7,14}$/.test(address)) throw new Http(400, 'bad_contact'); }
      if (ch === 'webhook') try { await target(address, cfg.allowHosts); } catch (e) { throw new Http(400, 'webhook_' + e.message); }
      if (q('SELECT count(*) n FROM contacts').get().n >= 50) throw new Http(409, 'too_many');
      const key = ch === 'webhook' ? randomBytes(32).toString('hex') : null;
      const id = store.tx(() => { const id = Number(q('INSERT INTO contacts(name,channel,address,level,min) VALUES(?,?,?,?,?)').run(name, ch, address, level, min).lastInsertRowid); if (key) q('UPDATE contacts SET secret=? WHERE id=?').run(secrets.seal(key, 'contact:' + id), id); audit.add(who, 'contact_add', `${name} ${ch} nivel ${level}`); return id; });
      return { id, secret: key };
    },
    removeContact(who, id) { const c = q('SELECT * FROM contacts WHERE id=?').get(id); if (!c) throw new Http(404, 'not_found'); store.tx(() => { q("UPDATE outbox SET state='dropped' WHERE contact=? AND state='pending'").run(id); q('DELETE FROM contacts WHERE id=?').run(id); audit.add(who, 'contact_remove', `${c.name} ${c.channel}`); }); },
    async test(who, id) { const c = q('SELECT * FROM contacts WHERE id=?').get(id); if (!c) throw new Http(404, 'not_found'); const m = { k: 'test:' + now(), kind: 'test', incident: null, severity: 'low', subject: 'Muralla: mensaje de prueba', body: `${cfg.org}. Esta es una prueba. Si la recibió, este contacto funciona.\n${link()}` }; let err = null; try { if (!send && !ready[c.channel]()) throw new Error('channel_not_configured'); await (send ? send(c, m) : providers[c.channel](c, m)); } catch (e) { err = String(e.message).slice(0, 80); } audit.add(who, err ? 'alert_test_failed' : 'alert_test', `${c.name} ${c.channel}${err ? ' ' + err : ''}`); return { ok: !err, error: err }; },
  };
  return A;
}
