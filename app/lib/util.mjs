import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export class Http extends Error { constructor(code, key) { super(key); this.code = code; } }
export const MIN = 60000, HOUR = 36e5, DAY = 864e5;
export const sha = (s) => createHash('sha256').update(s).digest('hex');
export const hmac = (key, s) => createHmac('sha256', key).update(s).digest('hex');
export const same = (a, b) => timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());
/* Text from outside: control characters out, length capped. Escaping happens where it is shown. */
export const str = (v, n = 120) => (v === undefined || v === null || typeof v === 'object' ? null : String(v).replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n) || null);
export const int = (v, lo, hi, or) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : or; };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const SEV = ['low', 'medium', 'high', 'critical'];
export const rank = (s) => SEV.indexOf(s);
export const EMAIL = /^[^\s@<>"',;:\\()[\]]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
/* DNI (8 digits), RUC (11) and card-like numbers never need to be readable in an alert or a log. */
const ID = /(?<![\d.:/-])\d{8}(?:\d{3}|\d{5,11})?(?![\d.:/-])/g;
export const maskText = (s) => (s ? s.replace(ID, (d) => '••••' + d.slice(-2)) : s);
export const maskActor = (s, key) => (s ? s.replace(ID, (d) => 'id-' + hmac(key, d).slice(0, 8)) : s);
