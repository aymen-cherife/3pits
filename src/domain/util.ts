import type { Day, Id, Line, Millimes } from './types';

const TZ = 'Africa/Tunis';
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

export const dayOf = (d: Date | string): Day => dayFmt.format(typeof d === 'string' ? new Date(d) : d);
export const today = (): Day => dayOf(new Date());
export const hour = (iso: string) => timeFmt.format(new Date(iso));
const utc = (d: Day) => new Date(d + 'T12:00:00Z');
export const addDays = (d: Day, n: number): Day => { const x = utc(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const diffDays = (a: Day, b: Day) => Math.round((utc(a).getTime() - utc(b).getTime()) / 864e5);
export const weekday = (d: Day) => (utc(d).getUTCDay() + 6) % 7; // lundi = 0
export const weekStart = (d: Day) => addDays(d, -weekday(d));
export const monthOf = (d: Day) => d.slice(0, 7);
export const addMonths = (d: Day, n: number): Day => { const x = utc(d.slice(0, 7) + '-01'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };

const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...o });
const fLong = f({ weekday: 'long', day: 'numeric', month: 'long' }), fShort = f({ day: 'numeric', month: 'short' });
const fMonthS = f({ month: 'short' }), fWd = f({ weekday: 'short' }), fMonth = f({ month: 'long', year: 'numeric' }), fNum = f({ day: '2-digit', month: '2-digit', year: 'numeric' }), fWdLong = f({ weekday: 'long' });
export const longDay = (d: Day) => fLong.format(utc(d));
export const shortDay = (d: Day) => fShort.format(utc(d));
export const wd = (d: Day) => fWd.format(utc(d)).replace('.', '');
export const monthName = (d: Day) => fMonth.format(utc(d));
export const monthShort = (d: Day) => fMonthS.format(utc(d));
export const numDay = (d: Day) => fNum.format(utc(d));
/** « aujourd'hui », « demain », « mardi », « 12 janv. » : comme on parle. */
export function sayDay(d: Day, now = today()): string {
  const n = diffDays(d, now);
  if (n === 0) return 'aujourd’hui';
  if (n === 1) return 'demain';
  if (n === -1) return 'hier';
  if (n > 1 && n < 7) return fWdLong.format(utc(d));
  if (n < -1 && n > -7) return fWdLong.format(utc(d)) + ' dernier';
  return shortDay(d);
}

const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf3 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const nfq = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });
/** 44 DT, 5,500 DT : les millimes n'apparaissent que s'ils existent. */
export const dt = (m: Millimes) => (m % 1000 === 0 ? nf0.format(m / 1000) : nf3.format(m / 1000)) + ' DT';
export const dt0 = (m: Millimes) => nf0.format(Math.round(m / 1000)) + ' DT';
export const dt3 = (m: Millimes) => nf3.format(m / 1000);
export const qty = (n: number) => nfq.format(n);
export const plural = (n: number, one: string, many = one + 's') => `${qty(n)} ${Math.abs(n) < 2 ? one : many}`;

export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
export const slug = (s: string) => norm(s).replace(/ /g, '-');
/** `crypto.randomUUID` n'existe qu'en https ou sur localhost. L'app doit aussi marcher sur http://192.168.x.x. */
export const uid = (): Id => {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
export const sum = <T>(xs: T[], fn: (x: T) => number) => xs.reduce((a, x) => a + fn(x), 0);
export const units = (ls: Line[]) => sum(ls, (l) => l.q);
export const merge = (ls: Line[]): Line[] => { const m = new Map<Id, number>(); for (const l of ls) m.set(l.p, (m.get(l.p) ?? 0) + l.q); return [...m].filter(([, q]) => q !== 0).map(([p, q]) => ({ p, q })); };
/** Un prix rond saisi TTC doit rester rond : 7,500 DT ne redevient jamais 7,501 à cause de l'arrondi du hors taxe. */
export const ttc = (ht: Millimes, tva: number) => { const v = Math.round(ht * (1 + tva / 100)), r = Math.round(v / 5) * 5; return Math.abs(v - r) <= 1 ? r : v; };
export const ht = (t: Millimes, tva: number) => Math.round(t / (1 + tva / 100));

/** Recherche tolérante : tous les mots tapés doivent commencer ou figurer dans le texte. */
export function match(q: string, ...texts: (string | undefined)[]): boolean {
  const hay = norm(texts.filter(Boolean).join(' '));
  return norm(q).split(' ').every((w) => hay.includes(w));
}
