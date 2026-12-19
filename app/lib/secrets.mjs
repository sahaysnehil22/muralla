import { createCipheriv, createDecipheriv, generateKeyPairSync, createPrivateKey, createPublicKey, randomBytes, sign, verify } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { legacy } from './config.mjs';

const put = (f, v) => { writeFileSync(f + '.new', v, { mode: 0o600 }); renameSync(f + '.new', f); };

/* Keys live in SECRETS_DIR, never in the database and never in a backup of it. */
export function openSecrets(cfg) {
  mkdirSync(cfg.secrets, { recursive: true, mode: 0o700 });
  const at = (n) => join(cfg.secrets, n);
  const simple = (name) => { const f = at(name), old = legacy(cfg, name); if (!existsSync(f)) put(f, old ? readFileSync(old, 'utf8').trim() : randomBytes(32).toString('hex')); return readFileSync(f, 'utf8').trim(); };
  const ringFile = at('master.json');
  if (!existsSync(ringFile)) put(ringFile, JSON.stringify({ current: 'k1', keys: { k1: randomBytes(32).toString('hex') } }));
  let ring = JSON.parse(readFileSync(ringFile, 'utf8'));
  const signFile = at('anchor.pem');
  if (!existsSync(signFile)) put(signFile, generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }));
  const priv = createPrivateKey(readFileSync(signFile)), pub = createPublicKey(priv);
  const S = {
    auditKey: simple('audit.key'), maskKey: simple('mask.key'), backupKey: simple('backup.key'),
    publicKey: pub.export({ type: 'spki', format: 'pem' }),
    sign: (text) => sign(null, Buffer.from(text), priv).toString('base64'),
    check: (text, sig) => { try { return verify(null, Buffer.from(text), pub, Buffer.from(sig, 'base64')); } catch { return false; } },
    /* `what` ties a value to its place, so one person's secret cannot be pasted onto another. */
    seal(text, what) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', Buffer.from(ring.keys[ring.current], 'hex'), iv); c.setAAD(Buffer.from(what)); const b = Buffer.concat([c.update(text, 'utf8'), c.final()]); return `${ring.current}:${Buffer.concat([iv, c.getAuthTag(), b]).toString('base64')}`; },
    open(v, what) { const [k, d] = v.split(':'), b = Buffer.from(d, 'base64'), key = ring.keys[k]; if (!key) throw new Error('unknown key ' + k); const c = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), b.subarray(0, 12)); c.setAAD(Buffer.from(what)); c.setAuthTag(b.subarray(12, 28)); return Buffer.concat([c.update(b.subarray(28)), c.final()]).toString('utf8'); },
    sealed: (v) => /^k\d+:/.test(v || ''),
    /* New key first, then re-encrypt, then drop the old ones. A crash in between loses nothing. */
    rotate(store) {
      const n = 'k' + (Math.max(...Object.keys(ring.keys).map((k) => Number(k.slice(1)))) + 1);
      ring = { current: n, keys: { ...ring.keys, [n]: randomBytes(32).toString('hex') } }; put(ringFile, JSON.stringify(ring));
      const done = store.tx(() => {
        let c = 0;
        for (const u of store.q('SELECT id,totp FROM users WHERE totp IS NOT NULL').all()) { store.q('UPDATE users SET totp=? WHERE id=?').run(S.seal(S.open(u.totp, 'totp:' + u.id), 'totp:' + u.id), u.id); c++; }
        for (const u of store.q('SELECT id,secret FROM contacts WHERE secret IS NOT NULL').all()) { store.q('UPDATE contacts SET secret=? WHERE id=?').run(S.seal(S.open(u.secret, 'contact:' + u.id), 'contact:' + u.id), u.id); c++; }
        return c;
      });
      ring = { current: n, keys: { [n]: ring.keys[n] } }; put(ringFile, JSON.stringify(ring)); return done;
    },
    keyName: () => ring.current,
  };
  return S;
}
