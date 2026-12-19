import net from 'node:net';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';
import { EMAIL } from './util.mjs';

/* Just enough SMTP to hand a message to the client's mail server. A password never travels without TLS. */
export async function sendMail(o, { to, subject, text }) {
  const from = o.from.match(/<([^>]+)>/)?.[1] || o.from;
  for (const a of [from, to]) if (!EMAIL.test(a)) throw new Error('bad_address');
  let sock = o.tls === 'tls' ? tls.connect({ host: o.host, port: o.port, servername: o.host }) : net.connect({ host: o.host, port: o.port });
  let buf = '', wait = null, dead = null;
  const feed = () => { const m = buf.match(/^(?:\d{3}-[^\r\n]*\r?\n)*(\d{3})(?: [^\r\n]*)?\r?\n/); if (m && wait) { buf = buf.slice(m[0].length); const w = wait; wait = null; w.ok({ code: Number(m[1]), text: m[0] }); } };
  const fail = (e) => { dead = e; if (wait) { const w = wait; wait = null; w.no(e); } };
  const hook = (s) => { s.setTimeout(15000, () => s.destroy(new Error('timeout'))); s.on('data', (d) => { buf += d.toString('utf8'); if (buf.length > 65536) s.destroy(new Error('smtp_noise')); feed(); }); s.on('error', (e) => fail(new Error(e.code || e.message))); s.on('close', () => fail(new Error('closed'))); };
  const read = (want) => new Promise((ok, no) => { if (dead) return no(dead); wait = { ok, no }; feed(); }).then((r) => { if (Math.floor(r.code / 100) !== want) throw Object.assign(new Error('smtp_' + r.code), { status: r.code }); return r; });
  const say = (line, want = 2) => { sock.write(line + '\r\n'); return read(want); };
  hook(sock);
  try {
    await read(2); let hi = await say('EHLO muralla');
    if (o.tls === 'starttls') {
      if (!/STARTTLS/i.test(hi.text)) throw new Error('starttls_missing');
      await say('STARTTLS'); sock.removeAllListeners(); buf = '';
      sock = await new Promise((ok, no) => { const t = tls.connect({ socket: sock, servername: net.isIP(o.host) ? undefined : o.host, host: o.host }, () => ok(t)); t.once('error', (e) => no(new Error(e.code || e.message))); });
      hook(sock); hi = await say('EHLO muralla');
    }
    if (o.user) { if (o.tls === 'none') throw new Error('password_needs_tls'); await say('AUTH PLAIN ' + Buffer.from(`\0${o.user}\0${o.pass}`).toString('base64')); }
    await say(`MAIL FROM:<${from}>`); await say(`RCPT TO:<${to}>`); await say('DATA', 3);
    const b64 = (s) => Buffer.from(s).toString('base64').replace(/.{76}/g, '$&\r\n');
    // The subject is split so that no header line runs past the limit and no character is cut in half.
    const words = []; let w = ''; for (const ch of subject.replace(/[\r\n]+/g, ' ')) { if (Buffer.byteLength(w + ch) > 42) { words.push(w); w = ''; } w += ch; } words.push(w);
    await say([`From: ${/<.*>/.test(o.from) ? o.from.replace(/[\r\n]/g, '') : `Muralla <${from}>`}`, `To: <${to}>`, `Subject: ${words.map((x) => `=?UTF-8?B?${Buffer.from(x).toString('base64')}?=`).join('\r\n ')}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${randomBytes(12).toString('hex')}@${from.split('@')[1]}>`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', 'Auto-Submitted: auto-generated', '', b64(text), '.'].join('\r\n'));
    sock.write('QUIT\r\n');
  } finally { sock.removeAllListeners('close'); sock.on('error', () => {}); sock.end(); setTimeout(() => sock.destroy(), 500).unref(); }
}
