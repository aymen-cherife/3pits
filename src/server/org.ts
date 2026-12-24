import 'server-only';
import { cookies } from 'next/headers';
import type { BrandId, User } from '@/domain/types';
import { DomainError } from '@/domain/types';
import { USERS } from '@/domain/seed';
import { kvGet, kvSet } from './db';
import { checkPin, decrypt, encrypt, hashPin, sign, verify } from './secret';

export type StoredUser = User & { pin?: string };
export const isDemo = () => (process.env.SEED ?? 'demo') === 'demo';

export async function users(): Promise<StoredUser[]> {
  const u = await kvGet<StoredUser[]>('users'); if (u) return u;
  let first: StoredUser[] = USERS;
  if (!isDemo()) {
    if (!process.env.ADMIN_CODE) throw new Error('ADMIN_CODE manquant pour créer le premier manager.');
    first = [{ id: 'slim', name: 'Manager', role: 'manager', brands: ['thedate', 'tamz'], pin: hashPin(process.env.ADMIN_CODE) }];
  }
  await kvSet('users', first); return first;
}
export const publicUser = ({ pin, ...u }: StoredUser): User & { hasPin: boolean } => ({ ...u, hasPin: !!pin });

const COOKIE = '3pits';
export async function me(): Promise<User | undefined> {
  const s = verify<{ u: string; e: number }>((await cookies()).get(COOKIE)?.value);
  if (!s || s.e < Date.now()) return;
  const u = (await users()).find((x) => x.id === s.u && !x.off); return u && publicUser(u);
}
export async function login(id: string, pin?: string) {
  const u = (await users()).find((x) => x.id === id && !x.off);
  if (!u) throw new DomainError('Profil inconnu');
  if (u.pin) {
    const k = `try:${id}`, t = (await kvGet<{ n: number; until: number }>(k)) ?? { n: 0, until: 0 };
    if (t.until > Date.now()) throw new DomainError('Trop d’essais. Réessaie dans quelques minutes.');
    if (!pin || !checkPin(pin, u.pin)) { const n = t.n + 1; await kvSet(k, { n: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 5 * 60e3 : 0 }); throw new DomainError('Code incorrect'); }
    if (t.n) await kvSet(k, { n: 0, until: 0 });
  } else if (!isDemo()) throw new DomainError('Ce profil n’a pas encore de code');
  (await cookies()).set(COOKIE, sign({ u: id, e: Date.now() + 90 * 864e5 }), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && !!process.env.VERCEL, path: '/', maxAge: 90 * 86400 });
  return publicUser(u);
}
export const logout = async () => (await cookies()).delete(COOKIE);

export async function saveUser(p: { id?: string; name?: string; role?: User['role']; brands?: BrandId[]; plate?: string; pin?: string; off?: boolean }, by: User) {
  const all = await users();
  let u = all.find((x) => x.id === p.id);
  if (!u) { if (!p.name || !p.role) throw new DomainError('Il faut un nom et un rôle'); if (!isDemo() && !p.pin) throw new DomainError('Il faut un code'); u = { id: crypto.randomUUID().slice(0, 8), name: p.name, role: p.role, brands: p.brands ?? [] }; all.push(u); }
  if (p.pin !== undefined && p.pin !== '' && !/^\d{4,8}$/.test(p.pin)) throw new DomainError('Le code doit avoir 4 à 8 chiffres');
  if (u.id === by.id && (p.off || (p.role && p.role !== 'manager'))) throw new DomainError('Tu ne peux pas te retirer toi-même');
  Object.assign(u, { name: p.name ?? u.name, role: p.role ?? u.role, brands: p.brands ?? u.brands, plate: p.plate ?? u.plate, off: p.off ?? u.off }); if (p.pin) u.pin = hashPin(p.pin);
  await kvSet('users', all); return all.map(publicUser);
}

// ── Réglages techniques. Les secrets sont chiffrés et ne repartent jamais vers le navigateur.
interface Tech { gemini?: string; model?: string; voiceModel?: string; voice?: string; extra?: string; smtp?: { host: string; port: number; user: string; pass: string; from: string } }
export const DEFAULTS = { model: 'gemini-4-hydrogen', voiceModel: 'gemini-3.8-flash-tts', voice: 'Kore' };
export async function tech() {
  const t = (await kvGet<Tech>('tech')) ?? {};
  return { key: t.gemini ? decrypt(t.gemini) : process.env.GEMINI_API_KEY || undefined, model: t.model || DEFAULTS.model, voiceModel: t.voiceModel ?? DEFAULTS.voiceModel, voice: t.voice || DEFAULTS.voice, extra: t.extra ?? '', smtp: t.smtp ? { ...t.smtp, pass: decrypt(t.smtp.pass) } : undefined };
}
export async function techPublic() {
  const t = await tech();
  return { keyHint: t.key ? '••••' + t.key.slice(-4) : null, fromEnv: !!process.env.GEMINI_API_KEY && t.key === process.env.GEMINI_API_KEY, model: t.model, voiceModel: t.voiceModel, voice: t.voice, extra: t.extra, smtp: t.smtp ? { host: t.smtp.host, port: t.smtp.port, user: t.smtp.user, from: t.smtp.from, set: true } : null };
}
export async function saveTech(p: { key?: string | null; model?: string; voiceModel?: string; voice?: string; extra?: string; smtp?: { host: string; port: number; user: string; pass?: string; from: string } | null }) {
  const t = (await kvGet<Tech>('tech')) ?? {};
  if (p.key === null) delete t.gemini; else if (p.key) t.gemini = encrypt(p.key.trim());
  for (const k of ['model', 'voiceModel', 'voice', 'extra'] as const) if (p[k] !== undefined) t[k] = p[k];
  if (p.smtp === null) delete t.smtp;
  else if (p.smtp) { const pass = p.smtp.pass ? encrypt(p.smtp.pass) : t.smtp?.pass; if (!pass) throw new DomainError('Il faut le mot de passe d’application'); t.smtp = { ...p.smtp, pass }; }
  await kvSet('tech', t); return techPublic();
}
