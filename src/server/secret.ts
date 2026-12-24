import 'server-only';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

let cached: string | undefined;
function secret() {
  if (cached) return cached;
  if (process.env.APP_SECRET) return (cached = process.env.APP_SECRET);
  if (process.env.DATABASE_URL) throw new Error('APP_SECRET manquant.');
  const dir = process.env.DATA_DIR || '.data', f = `${dir}/secret`;
  mkdirSync(dir, { recursive: true });
  if (!existsSync(f)) writeFileSync(f, randomBytes(32).toString('hex'), { mode: 0o600 });
  return (cached = readFileSync(f, 'utf8'));
}
const key = () => createHash('sha256').update('chiffrement:' + secret()).digest();

export function encrypt(text: string) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv), d = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64');
}
export function decrypt(b64: string) {
  const b = Buffer.from(b64, 'base64'), c = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  c.setAuthTag(b.subarray(12, 28)); return Buffer.concat([c.update(b.subarray(28)), c.final()]).toString('utf8');
}
const mac = (s: string) => createHmac('sha256', 'session:' + secret()).update(s).digest('base64url');
export const sign = (o: unknown) => { const b = Buffer.from(JSON.stringify(o)).toString('base64url'); return `${b}.${mac(b)}`; };
export function verify<T>(t?: string): T | undefined {
  const [b, m] = (t ?? '').split('.'); if (!b || !m) return;
  const x = Buffer.from(m), y = Buffer.from(mac(b)); if (x.length !== y.length || !timingSafeEqual(x, y)) return;
  try { return JSON.parse(Buffer.from(b, 'base64url').toString()); } catch { return; }
}
export const hashPin = (pin: string) => { const s = randomBytes(12).toString('hex'); return `${s}:${scryptSync(pin, s, 32).toString('hex')}`; };
export const checkPin = (pin: string, h: string) => { const [s, k] = h.split(':'); return timingSafeEqual(scryptSync(pin, s, 32), Buffer.from(k, 'hex')); };
