import type { Client, Day, Id, Invoice, InvoiceLine, Line, Millimes, PricedLine, State, Stop, Task } from './types';
import { addDays, diffDays, hour, monthOf, sum, ttc, units, weekStart } from './util';

export const rootOf = (s: State, id: Id): Id => s.clients[id]?.parent ?? id;
export const childrenOf = (s: State, id: Id) => Object.values(s.clients).filter((c) => c.parent === id && !c.archived);
/** Exception du client, sinon prix de l'enseigne, sinon prix de base. */
export const priceFor = (s: State, clientId: Id, p: Id): Millimes => {
  const c = s.clients[clientId];
  return c?.prices[p] ?? (c?.parent ? s.clients[c.parent]?.prices[p] : undefined) ?? s.products[p]?.price ?? 0;
};
export const clientName = (s: State, id: Id) => s.clients[id]?.name ?? 'Client supprimé';

export const linesTTC = (ls: PricedLine[]) => sum(ls, (l) => l.q * ttc(l.price, l.tva));
export const linesHT = (ls: { q: number; price: number }[]) => sum(ls, (l) => l.q * l.price);
export function totals(lines: InvoiceLine[], timbre: Millimes) {
  const by = new Map<number, number>();
  for (const l of lines) by.set(l.tva, (by.get(l.tva) ?? 0) + Math.round(l.q * l.price));
  const vat = [...by].sort((a, b) => b[0] - a[0]).map(([rate, base]) => ({ rate, base, amount: Math.round((base * rate) / 100) }));
  const net = sum(vat, (v) => v.base), tax = sum(vat, (v) => v.amount);
  return { net, vat, tax, timbre, total: net + tax + timbre };
}
export const invoiceTotal = (i: Invoice) => totals(i.lines, i.timbre).total;

export const stopsOn = (s: State, d: Day, driverId?: Id) =>
  Object.values(s.stops).filter((x) => x.date === d && x.status !== 'annule' && (!driverId || x.driverId === driverId)).sort(byRoad);
export const byRoad = (a: Stop, b: Stop) => a.pos - b.pos || a.createdAt.localeCompare(b.createdAt);
/** Durée comptée pour un arrêt, route comprise. */
export const SLOT = 40;
export const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Heure de chaque arrêt d'une tournée, en minutes : la vraie si c'est fait, celle posée, sinon une estimation à la suite. */
export function timeline(stops: Stop[]): Map<Id, number> {
  const out = new Map<Id, number>(); let cur = 8 * 60 + 40;
  for (const x of [...stops].sort((a, b) => Number(!a.result) - Number(!b.result) || (a.result && b.result ? a.result.at.localeCompare(b.result.at) : byRoad(a, b)))) {
    const t = x.result ? toMin(hour(x.result.at)) : x.time ? toMin(x.time) : cur;
    out.set(x.id, t);
    // Un arrêt validé le soir, après coup, ne repousse pas les suivants dans la nuit.
    if (t < 19 * 60) cur = Math.min(19 * 60 + 20, Math.max(cur, Math.ceil((t + SLOT) / 5) * 5));
  }
  return out;
}
export const doneAt = (x: Stop) => x.result!.at;

export interface DueItem { id: Id; kind: 'facture' | 'livraison'; label: string; date: Day; due: Day; total: Millimes; left: Millimes }
export interface Account { items: DueItem[]; billed: Millimes; unbilled: Millimes; paid: Millimes; balance: Millimes; late: Millimes; lateDays: number }

/** Écart ignoré : quelques millimes d'arrondi ne font pas une dette. */
const DUST = 100;

export function accounts(s: State): Record<Id, Account> {
  const acc: Record<Id, Account> = {};
  const get = (id: Id) => (acc[rootOf(s, id)] ??= { items: [], billed: 0, unbilled: 0, paid: 0, balance: 0, late: 0, lateDays: 0 });
  const issued = new Set<Id>();
  const credit: Record<Id, Millimes> = {};
  for (const i of Object.values(s.invoices)) if (i.status === 'emise') {
    const total = invoiceTotal(i), a = get(i.clientId);
    if (i.type === 'avoir') { a.billed -= total; credit[i.refId!] = (credit[i.refId!] ?? 0) + total; continue; }
    issued.add(i.id); a.billed += total;
    a.items.push({ id: i.id, kind: 'facture', label: i.number!, date: i.date, due: i.due, total, left: total });
  }
  for (const x of Object.values(s.stops)) if (x.status === 'fait' && !(x.invoiceId && issued.has(x.invoiceId))) {
    const total = linesTTC(x.result!.sold); if (!total) continue;
    const a = get(x.clientId), c = s.clients[rootOf(s, x.clientId)];
    a.unbilled += total;
    a.items.push({ id: x.id, kind: 'livraison', label: clientName(s, x.clientId), date: x.date, due: addDays(x.date, c?.terms ?? 0), total, left: total });
  }
  const pool: Record<Id, Millimes> = {};
  const byItem = new Map<Id, DueItem>();
  for (const a of Object.values(acc)) for (const it of a.items) byItem.set(it.id, it);
  const settle = (root: Id, amount: Millimes, target?: DueItem) => {
    let left = amount;
    if (target) { const n = Math.min(left, Math.max(0, target.left)); target.left -= n; left -= n; }
    pool[root] = (pool[root] ?? 0) + left;
  };
  for (const [inv, amt] of Object.entries(credit)) { const it = byItem.get(inv); if (it) settle(rootOf(s, s.invoices[inv].clientId), amt, it); }
  for (const p of Object.values(s.payments)) {
    get(p.clientId).paid += p.amount;
    const st = p.stopId ? s.stops[p.stopId] : undefined;
    settle(rootOf(s, p.clientId), p.amount, byItem.get(p.invoiceId ?? '') ?? (st ? byItem.get(st.invoiceId ?? '') ?? byItem.get(st.id) : undefined));
  }
  for (const [root, a] of Object.entries(acc)) {
    a.items.sort((x, y) => x.date.localeCompare(y.date));
    let left = pool[root] ?? 0;
    // Les livraisons qui sont des retours nets viennent en déduction.
    for (const it of a.items) if (it.left < 0) { left -= it.left; it.left = 0; }
    for (const it of a.items) { const n = Math.min(left, it.left); it.left -= n; left -= n; if (it.left <= DUST) it.left = 0; }
    a.balance = a.billed + a.unbilled - a.paid;
    if (Math.abs(a.balance) <= DUST) a.balance = 0;
  }
  return acc;
}
export function withLate(acc: Record<Id, Account>, now: Day) {
  for (const a of Object.values(acc)) {
    a.late = 0; a.lateDays = 0;
    for (const it of a.items) if (it.left > 0 && it.due < now) { a.late += it.left; a.lateDays = Math.max(a.lateDays, diffDays(now, it.due)); }
  }
  return acc;
}
export const emptyAccount: Account = { items: [], billed: 0, unbilled: 0, paid: 0, balance: 0, late: 0, lateDays: 0 };

export const recipeCost = (s: State, p: Id): Millimes | undefined => {
  const r = s.recipes[p]; if (!r?.items.length || !r.yield) return;
  return Math.round(sum(r.items, (i) => i.q * (s.materials[i.m]?.price ?? 0)) / r.yield);
};
export const costOf = (s: State, p: Id): Millimes | undefined => (s.settings.recipes ? recipeCost(s, p) : undefined) ?? s.products[p]?.cost;

/** Valeur vendue par jour, hors taxe : livraisons acceptées, dépôts vendus et factures libres. */
export function sales(s: State) {
  const out: { date: Day; clientId: Id; p?: Id; q: number; ht: Millimes }[] = [];
  for (const x of Object.values(s.stops)) if (x.status === 'fait') for (const l of x.result!.sold) out.push({ date: x.date, clientId: x.clientId, p: l.p, q: l.q, ht: l.q * l.price });
  for (const i of Object.values(s.invoices)) if (i.status === 'emise') {
    if (i.type === 'avoir') for (const l of i.lines) out.push({ date: i.date, clientId: i.clientId, p: l.p, q: -l.q, ht: -l.q * l.price });
    else if (!i.stopIds.length) for (const l of i.lines) out.push({ date: i.date, clientId: i.clientId, p: l.p, q: l.q, ht: l.q * l.price });
  }
  return out;
}

export function monthStats(s: State, now: Day) {
  const all = sales(s), m = monthOf(now), prev = monthOf(addDays(m + '-01', -1)), dom = now.slice(8);
  const cur = all.filter((x) => monthOf(x.date) === m && x.date <= now);
  // Comparaison honnête : même nombre de jours le mois dernier.
  const before = all.filter((x) => monthOf(x.date) === prev && x.date.slice(8) <= dom);
  const pays = Object.values(s.payments);
  const w0 = weekStart(now);
  const weeks = Array.from({ length: 8 }, (_, i) => { const a = addDays(w0, -7 * (7 - i)); return { from: a, ht: sum(all.filter((x) => x.date >= a && x.date < addDays(a, 7)), (x) => x.ht) }; });
  const top = new Map<Id, { q: number; ht: number }>();
  for (const x of cur) if (x.p) { const t = top.get(x.p) ?? { q: 0, ht: 0 }; t.q += x.q; t.ht += x.ht; top.set(x.p, t); }
  const margin = sum(cur, (x) => { const c = x.p ? costOf(s, x.p) : undefined; return c === undefined ? 0 : x.ht - c * x.q; });
  const costed = sum(cur.filter((x) => x.p && costOf(s, x.p) !== undefined), (x) => x.ht);
  return {
    sold: sum(cur, (x) => x.ht), soldBefore: sum(before, (x) => x.ht),
    received: sum(pays.filter((p) => monthOf(p.date) === m && p.method !== 'retenue'), (p) => p.amount),
    spent: sum(Object.values(s.purchases).filter((p) => monthOf(p.date) === m), (p) => p.total),
    weeks, top: [...top].map(([p, t]) => ({ p, ...t })).sort((a, b) => b.ht - a.ht), marginRate: costed ? margin / costed : undefined,
  };
}

/** Ce qu'il faut fournir sur une période, face au stock, et donc ce qu'il faut produire. */
export function supply(s: State, from: Day, to: Day) {
  const stops = Object.values(s.stops).filter((x) => x.status === 'prevu' && x.date >= from && x.date <= to && x.planned.length);
  const by = new Map<Id, { total: number; rows: { stop: Stop; q: number }[] }>();
  for (const x of stops) for (const l of x.planned) { const e = by.get(l.p) ?? { total: 0, rows: [] }; e.total += l.q; e.rows.push({ stop: x, q: l.q }); by.set(l.p, e); }
  const planned: Record<Id, number> = {};
  for (const t of Object.values(s.tasks)) if (t.kind === 'production' && !t.done && t.productId && (t.date ?? to) <= to) planned[t.productId] = (planned[t.productId] ?? 0) + (t.q ?? 0);
  const inVans: Record<Id, number> = {};
  for (const v of Object.values(s.vans)) for (const [p, q] of Object.entries(v.stock)) inVans[p] = (inVans[p] ?? 0) + q;
  return [...by].map(([p, e]) => {
    const stock = (s.stock[p] ?? 0) + (inVans[p] ?? 0);
    const missing = Math.max(0, e.total - stock);
    return { p, ...e, stock, planned: planned[p] ?? 0, missing, make: Math.max(0, missing - (planned[p] ?? 0)) };
  }).sort((a, b) => b.make - a.make || b.missing - a.missing || b.total - a.total);
}

/** Ce qui manquera, jour par jour : le stock et les fabrications prévues se vident au fil des livraisons. */
export function shortages(s: State, now: Day, to: Day): Map<Day, Line[]> {
  const have = new Map<Id, number>(Object.entries(s.stock)), out = new Map<Day, Line[]>(), add = (p: Id, q: number) => have.set(p, (have.get(p) ?? 0) + q);
  for (const v of Object.values(s.vans)) for (const [p, q] of Object.entries(v.stock)) add(p, q);
  const make = Object.values(s.tasks).filter((t) => t.kind === 'production' && !t.done && t.productId && t.q);
  for (const t of make) if (!t.date || t.date < now) add(t.productId!, t.q!);
  for (let d = now; d <= to; d = addDays(d, 1)) {
    for (const t of make) if (t.date === d) add(t.productId!, t.q!);
    const need = new Map<Id, number>(), miss: Line[] = [];
    for (const x of stopsOn(s, d)) if (x.status === 'prevu') for (const l of x.planned) need.set(l.p, (need.get(l.p) ?? 0) + l.q);
    for (const [p, q] of need) { const left = (have.get(p) ?? 0) - q; if (left < 0) miss.push({ p, q: Math.min(q, -left) }); have.set(p, Math.max(0, left)); }
    if (miss.length) out.set(d, miss.sort((a, b) => b.q - a.q));
  }
  return out;
}
/** Ordre réel d'une tournée : ce qui est fait, dans l'ordre où c'est arrivé, puis ce qui reste. */
export const roadOf = (xs: Stop[]) => [...xs.filter((x) => x.status !== 'prevu').sort((a, b) => (a.result?.at ?? '').localeCompare(b.result?.at ?? '')), ...xs.filter((x) => x.status === 'prevu').sort(byRoad)];
/** Valeur d'un arrêt : le vendu s'il est fait, sinon ce qui est prévu au prix du client. TTC. */
export const stopWorth = (s: State, x: Stop): Millimes => (x.result ? linesTTC(x.result.sold) : sum(x.planned, (l) => l.q * ttc(priceFor(s, x.clientId, l.p), s.products[l.p]?.tva ?? 19)));

/** À quoi sert un paiement : la facture visée d'abord, puis les plus anciennes dettes. Même règle que `accounts`. */
export function settles(a: Account, amount: Millimes, invoiceId?: Id) {
  const open = a.items.filter((i) => i.left > 0), first = open.filter((i) => i.id === invoiceId), out: { item: DueItem; pay: Millimes; left: Millimes }[] = []; let rest = amount;
  for (const item of [...first, ...open.filter((i) => i.id !== invoiceId)]) { if (rest <= 0) break; const pay = Math.min(rest, item.left); out.push({ item, pay, left: item.left - pay }); rest -= pay; }
  return { rows: out, rest };
}

/** Proposition de remise en rayon : ramener le magasin au niveau du dernier passage. */
export function suggestRefill(s: State, clientId: Id): Line[] {
  const last = lastVisits(s, clientId, 3);
  const by = new Map<Id, number>();
  for (const x of last) for (const l of x.result!.sold) if (l.q > 0) by.set(l.p, Math.max(by.get(l.p) ?? 0, l.q));
  return [...by].map(([p, q]) => ({ p, q }));
}
export const lastVisits = (s: State, clientId: Id, n = 5) =>
  Object.values(s.stops).filter((x) => x.clientId === clientId && x.status === 'fait').sort((a, b) => b.date.localeCompare(a.date)).slice(0, n);

export function suggestLoad(s: State, driverId: Id, d: Day): Line[] {
  const need = new Map<Id, number>();
  for (const x of stopsOn(s, d, driverId)) if (x.status === 'prevu') for (const l of x.planned.length ? x.planned : suggestRefill(s, x.clientId)) need.set(l.p, (need.get(l.p) ?? 0) + l.q);
  const van = s.vans[driverId]?.stock ?? {};
  return [...need].map(([p, q]) => ({ p, q: Math.max(0, q - (van[p] ?? 0)) })).filter((l) => l.q > 0);
}

export const cashHeld = (s: State, driverId: Id) =>
  sum(Object.values(s.payments).filter((p) => p.driverId === driverId && p.method === 'especes'), (p) => p.amount) - sum(s.handovers.filter((h) => h.driverId === driverId), (h) => h.amount);

export const vanLines = (s: State, driverId: Id): Line[] => Object.entries(s.vans[driverId]?.stock ?? {}).filter(([, q]) => q !== 0).map(([p, q]) => ({ p, q }));

export const openTasks = (s: State, d: Day, who?: Id): Task[] =>
  Object.values(s.tasks).filter((t) => (!who || t.who === who) && (t.done ? t.done === d : !t.date || t.date <= d))
    .sort((a, b) => Number(!!a.done) - Number(!!b.done) || (a.time ?? '99').localeCompare(b.time ?? '99') || (a.date ?? '9').localeCompare(b.date ?? '9'));

export const unbilledStops = (s: State) => Object.values(s.stops).filter((x) => x.status === 'fait' && !x.invoiceId && linesTTC(x.result!.sold) > 0);

/** Une promesse d'horaire est en danger si l'heure est passée et l'arrêt pas fait. */
export const isLate = (x: Stop, nowIso: string, nowDay: Day, nowHour: string) => x.status === 'prevu' && !!x.promise && x.date === nowDay && nowHour > x.promise;

/** Jours bouclés d'affilée, dimanche ignoré. */
export function streak(s: State, now: Day) {
  let n = 0, d = s.days[now] ? now : addDays(now, -1);
  for (let guard = 0; guard < 400; guard++, d = addDays(d, -1)) {
    if (s.days[d]) n++; else if (new Date(d + 'T12:00:00Z').getUTCDay() !== 0) break;
  }
  return n;
}
export function driverStreak(s: State, driverId: Id) {
  const rs = Object.values(s.routes).filter((r) => r.driverId === driverId && r.back).sort((a, b) => b.date.localeCompare(a.date));
  let n = 0; for (const r of rs) { if (r.back!.gap.length) break; n++; } return n;
}
/** Avancement du jour : arrêts et tâches. Les questions s'ajoutent côté écran. */
export function dayProgress(s: State, d: Day, who?: Id) {
  const st = stopsOn(s, d, who), ts = openTasks(s, d, who).filter((t) => t.done || t.date);
  return { done: st.filter((x) => x.status !== 'prevu').length + ts.filter((t) => t.done).length, total: st.length + ts.length };
}
export const plannedUnits = (x: Stop) => units(x.planned);
export const isShop = (c: Client) => c.kind !== 'enseigne';

export interface Expected { clientId: Id; lines: Line[]; last?: Day; every?: number; due?: Day; next?: Day }
/** Qui va sans doute commander, et quoi : son rythme et sa dernière commande. Le plus attendu d'abord. */
export function expectedOrders(s: State, now: Day): Expected[] {
  const by = new Map<Id, Stop[]>();
  for (const x of Object.values(s.stops)) if (x.status !== 'annule') { const l = by.get(x.clientId); if (l) l.push(x); else by.set(x.clientId, [x]); }
  const kids = new Set(Object.values(s.clients).filter((c) => !c.archived && c.parent).map((c) => c.parent!));
  const out = Object.values(s.clients).filter((c) => !c.archived && !kids.has(c.id)).map((c): Expected => {
    const xs = by.get(c.id) ?? [], done = xs.filter((x) => x.status === 'fait').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
    const next = xs.filter((x) => x.status === 'prevu' && x.date >= now).map((x) => x.date).sort()[0];
    const gaps = done.slice(1).map((x, i) => diffDays(done[i].date, x.date)).filter((g) => g > 0).sort((a, b) => a - b);
    const every = c.every ?? (gaps.length >= 2 ? gaps[gaps.length >> 1] : undefined), last = done[0]?.date;
    return { clientId: c.id, lines: done.find((x) => x.planned.length)?.planned ?? [], last, every, due: last && every ? addDays(last, every) : undefined, next };
  });
  // Ceux qui passent commande d'abord ; une livraison déjà prévue repousse la commande suivante d'un rythme.
  const rank = (e: Expected) => (s.clients[e.clientId].mode === 'commande' ? 0 : 1), at = (e: Expected) => (e.next ? addDays(e.next, e.every ?? 14) : e.due ?? '9');
  return out.sort((a, b) => rank(a) - rank(b) || at(a).localeCompare(at(b)) || (b.last ?? '').localeCompare(a.last ?? ''));
}

/** Ce qu'un client doit, rangé par âge. Une livraison pas encore facturée devient un retard comme le reste. */
export interface Aging { unbilled: Millimes; coming: Millimes; late: Millimes; old: Millimes; total: Millimes }
export function aging(a: Account, now: Day): Aging {
  const o: Aging = { unbilled: 0, coming: 0, late: 0, old: 0, total: 0 };
  for (const i of a.items) if (i.left > 0) { const d = diffDays(now, i.due); o[d > 30 ? 'old' : d > 0 ? 'late' : i.kind === 'livraison' ? 'unbilled' : 'coming'] += i.left; o.total += i.left; }
  return o;
}
