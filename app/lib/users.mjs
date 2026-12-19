import { createHmac, randomBytes, scrypt as scryptCb } from 'node:crypto';
import { promisify } from 'node:util';
import { DAY, EMAIL, HOUR, Http, MIN, same, sha, str } from './util.mjs';

const scrypt = promisify(scryptCb), SC = { N: 1 << 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const hashPw = async (pw, salt) => (await scrypt(pw.normalize('NFKC'), salt, 32, SC)).toString('hex');
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32 = (buf) => { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)]; return out; };
const unb32 = (s) => { let bits = ''; for (const c of s) bits += B32.indexOf(c).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2))); };
export const totp = (key, step) => { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = createHmac('sha1', unb32(key)).update(m).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };
const ROLES = ['admin', 'analyst', 'auditor'], okPw = (p) => typeof p === 'string' && p.length >= 12 && p.length <= 200;
const WEAK = /^(.)\1+$|^(?:0?1234567890?)+|password|contrase|muralla|qwerty/i;

export function openUsers({ store, cfg, secrets, audit, alerts, now, changed }) {
  const { q, tx } = store, dummy = randomBytes(16).toString('hex'); let hashing = 0;
  const work = async (pw, salt) => { if (hashing >= 4) throw new Http(503, 'slow_down'); hashing++; try { return await hashPw(pw, salt); } finally { hashing--; } };
  const admins = (not) => q("SELECT count(*) n FROM users WHERE role='admin' AND disabled=0 AND id<>?").get(not).n;
  const one = (id) => { const u = q('SELECT * FROM users WHERE id=?').get(id); if (!u) throw new Http(404, 'not_found'); return u; };
  const kick = (id, but = '') => q('DELETE FROM sessions WHERE user=? AND id<>?').run(id, but);
  const code = (u, c) => { const key = secrets.open(u.totp, 'totp:' + u.id), s0 = Math.floor(now() / 30000); for (const s of [s0 - 1, s0, s0 + 1]) if (s > u.totp_step && same(totp(key, s), c || '')) { q('UPDATE users SET totp_step=? WHERE id=?').run(s, u.id); return true; } return false; };
  const U = {
    /* Version 1 kept these in the clear. Runs once, on the first start after the upgrade. */
    sealOld() { let n = 0; for (const u of q('SELECT id,totp FROM users WHERE totp IS NOT NULL').all()) if (!secrets.sealed(u.totp)) { q('UPDATE users SET totp=? WHERE id=?').run(secrets.seal(u.totp, 'totp:' + u.id), u.id); n++; } return n; },
    async create(email, name, role, pw) { const salt = randomBytes(16).toString('hex'), h = await hashPw(pw, salt); return Number(q('INSERT INTO users(email,name,role,salt,hash,created) VALUES(?,?,?,?,?,?)').run(email, name, role, salt, h, now()).lastInsertRowid); },
    list: () => q('SELECT id,email,name,role,totp_on,disabled FROM users ORDER BY id').all().map((u) => ({ ...u, sessions: q('SELECT count(*) n FROM sessions WHERE user=? AND expires>?').get(u.id, now()).n })),
    /* One link, one use. Only its fingerprint is kept. */
    invite(who, b) {
      const email = String(b.email || '').trim().toLowerCase(); if (!EMAIL.test(email) || !ROLES.includes(b.role)) throw new Http(400, 'bad_user'); if (q('SELECT 1 x FROM users WHERE email=?').get(email)) throw new Http(409, 'exists');
      const t = randomBytes(32).toString('base64url'); tx(() => { q("DELETE FROM invites WHERE email=? AND kind='invite'").run(email); q("INSERT INTO invites VALUES(?,'invite',?,?,?,?,?)").run(sha(t), email, str(b.name, 60) || email, b.role, now() + 3 * DAY, who); audit.add(who, 'user_invite', `${email} ${b.role}`); }); return { token: t, expires: now() + 3 * DAY };
    },
    reset(who, id) { const u = one(id), t = randomBytes(32).toString('base64url'); tx(() => { q("DELETE FROM invites WHERE email=? AND kind='reset'").run(u.email); q("INSERT INTO invites VALUES(?,'reset',?,?,?,?,?)").run(sha(t), u.email, u.name, u.role, now() + 2 * HOUR, who); audit.add(who, 'user_reset_link', u.email); }); return { token: t, expires: now() + 2 * HOUR }; },
    async accept(token, pw) {
      const i = q('SELECT * FROM invites WHERE id=? AND expires>?').get(sha(String(token || '')), now()); if (!i) throw new Http(400, 'bad_link'); if (!okPw(pw) || WEAK.test(pw)) throw new Http(400, 'bad_password');
      const salt = randomBytes(16).toString('hex'), h = await work(pw, salt);
      tx(() => { if (!q('DELETE FROM invites WHERE id=?').run(i.id).changes) throw new Http(400, 'bad_link');
        if (i.kind === 'invite') { if (q('SELECT 1 x FROM users WHERE email=?').get(i.email)) throw new Http(409, 'exists'); q('INSERT INTO users(email,name,role,salt,hash,created) VALUES(?,?,?,?,?,?)').run(i.email, i.name, i.role, salt, h, now()); audit.add(i.email, 'user_add', i.role); }
        else { const u = q('SELECT id FROM users WHERE email=?').get(i.email); if (!u) throw new Http(400, 'bad_link'); q('UPDATE users SET salt=?,hash=? WHERE id=?').run(salt, h, u.id); kick(u.id); q('DELETE FROM login_fails WHERE email=?').run(i.email); audit.add(i.email, 'password_reset'); } });
      changed(); return { email: i.email };
    },
    change(me, id, b) {
      const u = one(id);
      tx(() => {
        if (b.role !== undefined) { if (!ROLES.includes(b.role)) throw new Http(400, 'bad_user'); if (u.role === 'admin' && b.role !== 'admin' && !admins(id)) throw new Http(409, 'last_admin'); q('UPDATE users SET role=? WHERE id=?').run(b.role, id); kick(id, me.sid); audit.add(me.email, 'user_role', `${u.email} ${u.role} -> ${b.role}`); }
        if (b.disabled !== undefined) { if (b.disabled && u.role === 'admin' && !admins(id)) throw new Http(409, 'last_admin'); q('UPDATE users SET disabled=? WHERE id=?').run(b.disabled ? 1 : 0, id); if (b.disabled) kick(id); audit.add(me.email, b.disabled ? 'user_disable' : 'user_enable', u.email); }
        if (b.totpReset) { q('UPDATE users SET totp=NULL,totp_on=0,totp_step=0 WHERE id=?').run(id); q('DELETE FROM recovery WHERE user=?').run(id); kick(id); audit.add(me.email, 'totp_reset', u.email); alerts.system(`totp_reset:${id}:${now()}`, 'high', 'Se quitó el segundo factor de una persona', `${me.email} quitó el segundo factor de ${u.email}. Si nadie lo pidió, revise el registro ahora.`); }
        if (b.kick) { kick(id, me.sid); audit.add(me.email, 'user_kick', u.email); }
      });
      changed();
    },
    totpStart(me) { if (me.totp_on) throw new Http(409, 'exists'); const k = b32(randomBytes(20)); q('UPDATE users SET totp=? WHERE id=?').run(secrets.seal(k, 'totp:' + me.id), me.id); return { key: k, uri: `otpauth://totp/Muralla:${encodeURIComponent(me.email)}?secret=${k}&issuer=Muralla` }; },
    codes(id) { const list = Array.from({ length: 10 }, () => { const s = b32(randomBytes(10)).slice(0, 12); return s.match(/.{4}/g).join('-'); }); q('DELETE FROM recovery WHERE user=?').run(id); for (const c of list) q('INSERT INTO recovery VALUES(?,?)').run(id, sha(c.replace(/-/g, ''))); return list; },
    totpConfirm(me, c) { if (me.totp_on || !me.totp || !code(me, String(c || '').replace(/\D/g, ''))) throw new Http(400, 'bad_code'); return tx(() => { q('UPDATE users SET totp_on=1 WHERE id=?').run(me.id); kick(me.id, me.sid); const codes = U.codes(me.id); audit.add(me.email, 'totp_on'); changed(); return { codes }; }); },
    async login(b, ip) {
      const email = String(b.email || '').trim().toLowerCase().slice(0, 200), t = now(), from = t - 15 * MIN, u = q('SELECT * FROM users WHERE email=?').get(email);
      const here = q('SELECT count(*) n FROM login_fails WHERE email=? AND ip=? AND ts>?').get(email, ip, from).n, all = q('SELECT count(*) n FROM login_fails WHERE email=? AND ts>?').get(email, from).n;
      const known = !!u && !!q('SELECT 1 x FROM login_ips WHERE user=? AND ip=? AND ts>?').get(u.id, ip, t - 30 * DAY);
      const ok = same(await work(String(b.password || '').slice(0, 200), u?.salt || dummy), u?.hash || 'x');
      /* The lock follows the address that fails, not the person, so a stranger cannot lock an administrator out.
         Under a wide attack only addresses the person has used before may try. */
      if (here >= 5 || (all >= 25 && !known)) throw new Http(429, 'locked');
      const miss = (why, detail) => {
        tx(() => { q('INSERT INTO login_fails VALUES(?,?,?)').run(email, ip, t); if (!u) return; audit.add(u.email, here + 1 >= 5 ? 'login_locked' : 'login_failed', detail); if (all + 1 === 5 || all + 1 === 25) alerts.system(`login:${u.id}:${all + 1}:${Math.floor(t / HOUR)}`, u.role === 'admin' ? 'high' : 'medium', 'Intentos fallidos de entrar a la consola', `${all + 1} intentos fallidos en 15 minutos contra ${u.email}. Última dirección: ${ip}. La persona puede seguir entrando desde sus direcciones habituales.`); });
        throw new Http(401, why);
      };
      if (!u || !ok) miss('bad_login', ip);
      if (u.disabled) throw new Http(403, 'disabled');
      if (u.totp_on) {
        if (!b.code) throw new Http(401, 'need_code');
        const raw = String(b.code), spare = raw.toUpperCase().replace(/[^A-Z2-7]/g, '');
        if (spare.length === 12 && /[A-Z]/.test(raw.toUpperCase()) && q('DELETE FROM recovery WHERE user=? AND hash=?').run(u.id, sha(spare)).changes) { audit.add(u.email, 'recovery_used', `${q('SELECT count(*) n FROM recovery WHERE user=?').get(u.id).n} restantes`); alerts.system(`recovery:${u.id}:${t}`, 'medium', 'Se usó un código de recuperación', `${u.email} entró con un código de recuperación desde ${ip}.`); }
        else if (!code(u, raw.replace(/\D/g, ''))) miss('bad_code', ip + ' code');
      }
      const tok = randomBytes(32).toString('base64url');
      tx(() => { q('DELETE FROM login_fails WHERE email=? AND ip=?').run(email, ip); q('INSERT INTO login_ips VALUES(?,?,?) ON CONFLICT DO UPDATE SET ts=excluded.ts').run(u.id, ip, t); q('INSERT INTO sessions VALUES(?,?,?,?)').run(sha(tok), u.id, t + 8 * HOUR, t); audit.add(u.email, 'login', ip); });
      return tok;
    },
    session(id) { const t = now(), s = id && q('SELECT * FROM sessions WHERE id=? AND expires>? AND seen>?').get(id, t, t - 30 * MIN); if (!s) throw new Http(401, 'sign_in'); if (t - s.seen > MIN) q('UPDATE sessions SET seen=? WHERE id=?').run(t, id); const u = q('SELECT * FROM users WHERE id=?').get(s.user); if (!u || u.disabled) throw new Http(401, 'sign_in'); return { ...u, sid: id }; },
  };
  return U;
}
