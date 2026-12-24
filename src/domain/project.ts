import type { Id, State, User } from './types';
import { accounts, rootOf } from './select';
import { addDays, today } from './util';

const pick = <T>(o: Record<string, T>, f: (x: T, k: string) => boolean) => Object.fromEntries(Object.entries(o).filter(([k, x]) => f(x, k)));

/** Ce que chaque rôle reçoit. Le tri se fait ici, côté serveur : cacher un bouton ne suffit pas. */
export function project(s: State, u: User): State {
  const now = today();
  if (u.role === 'livreur') {
    const stops = pick(s.stops, (x) => x.driverId === u.id && x.date >= addDays(now, -45));
    const acc = accounts(s), owed: Record<Id, number> = {};
    for (const c of Object.values(s.clients)) if (!c.parent && c.kind === 'epicerie') { const b = acc[rootOf(s, c.id)]?.balance; if (b) owed[c.id] = b; }
    return {
      ...s, stops, owed,
      products: Object.fromEntries(Object.entries(s.products).map(([k, { cost: _, ...p }]) => [k, p])),
      stock: {}, materials: {}, recipes: {}, batches: [], purchases: {}, invoices: {},
      clients: Object.fromEntries(Object.entries(s.clients).filter(([, c]) => !c.archived).map(([k, { note: _n, mf: _m, email: _e, ...c }]) => [k, c])),
      vans: pick(s.vans, (_, k) => k === u.id), routes: pick(s.routes, (r) => r.driverId === u.id),
      payments: pick(s.payments, (p) => p.driverId === u.id), handovers: s.handovers.filter((h) => h.driverId === u.id),
      tasks: pick(s.tasks, (t) => t.who === u.id), memory: {}, asks: pick(s.asks, (a) => a.from === u.id), answers: {},
      counters: {}, log: s.log.filter((l) => l.by === u.id).slice(-40), settings: { ...s.settings, weekGoal: undefined },
    };
  }
  if (u.role === 'comptable') return { ...s, memory: pick(s.memory, (m) => m.by === u.id), asks: pick(s.asks, (a) => a.from === u.id), answers: {}, vans: {}, shelf: {}, tasks: pick(s.tasks, (t) => t.who === u.id), log: s.log.filter((l) => /invoice|payment|purchase/.test(l.type)).slice(-200) };
  return { ...s, log: s.log.slice(-300) };
}
