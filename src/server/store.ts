import 'server-only';
import type { Action, BrandId, State, User } from '@/domain/types';
import { DomainError } from '@/domain/types';
import { applyMut, check, emptyState } from '@/domain/actions';
import { BRANDS, seed } from '@/domain/seed';
import { today } from '@/domain/util';
import { db, kvGet, kvSet, type Sql } from './db';
import { isDemo } from './org';

/** Le journal d'événements est la vérité. L'état est un cache en mémoire, recalculé à partir du journal. */
interface Cache { seq: number; events: Action[]; undone: Set<string>; ids: Set<string>; state: State }
const g = globalThis as unknown as { __st?: Map<BrandId, Cache> };
const cache = (g.__st ??= new Map());

const row = (r: any): Action => ({ id: r.id, type: r.type, payload: r.payload, at: new Date(r.at).toISOString(), by: r.by_user, ...(r.via ? { via: r.via } : {}) });
const blank = (b: BrandId): Cache => ({ seq: 0, events: [], undone: new Set(), ids: new Set(), state: emptyState(b, BRANDS[b].settings) });

function replay(brand: BrandId, events: Action[], undone: Set<string>) {
  const s = emptyState(brand, BRANDS[brand].settings);
  for (const e of events) if (e.type !== 'undo' && !undone.has(e.id)) applyMut(s, e);
  return s;
}
async function insert(q: Sql, brand: BrandId, a: Action) {
  return Number((await q.query<{ seq: string }>('insert into events (brand, id, type, payload, at, by_user, via) values ($1,$2,$3,$4::jsonb,$5,$6,$7) returning seq', [brand, a.id, a.type, JSON.stringify(a.payload), a.at, a.by, a.via ?? null])).rows[0].seq);
}
async function sync(q: Sql, brand: BrandId): Promise<Cache> {
  let c = cache.get(brand) ?? blank(brand);
  const epoch = (await q.query<{ v: number }>('select v from kv where k = $1', [`epoch:${brand}`])).rows[0]?.v ?? 0;
  if ((c as any).epoch !== epoch) { c = blank(brand); (c as any).epoch = epoch; }
  const got = (await q.query('select * from events where brand = $1 and seq > $2 order by seq', [brand, c.seq])).rows;
  // Une autre lecture a pu avancer ce même cache pendant la requête.
  const rows = got.filter((r: any) => Number(r.seq) > c.seq);
  if (rows.length) {
    const fresh = rows.map(row); let full = false;
    for (const e of fresh) { c.events.push(e); c.ids.add(e.id); if (e.type === 'undo') { c.undone.add(e.payload.target); full = true; } }
    if (full) c.state = replay(brand, c.events, c.undone); else { const s = structuredClone(c.state); for (const e of fresh) applyMut(s, e); c.state = s; }
    c.seq = Number(rows[rows.length - 1].seq);
  }
  cache.set(brand, c); return c;
}
async function ensureSeed(brand: BrandId) {
  if (await kvGet(`seeded:${brand}`)) return;
  const d = await db();
  await d.tx(async (q) => {
    await lock(q, brand);
    if ((await q.query('select 1 from kv where k = $1', [`seeded:${brand}`])).rows.length) return;
    const evs = seed(brand, today(), isDemo() ? 'demo' : 'vide');
    // Insertion groupée : une seule requête pour tout le jeu de départ.
    await q.query(`insert into events (brand, id, type, payload, at, by_user) select $1, x->>'id', x->>'type', x->'payload', (x->>'at')::timestamptz, x->>'by' from jsonb_array_elements($2::jsonb) with ordinality t(x, n) order by n`, [brand, JSON.stringify(evs)]);
    await kvSet(`seeded:${brand}`, today(), q);
  });
}
const lock = (q: Sql, brand: string) => q.query('select pg_advisory_xact_lock(hashtext($1))', [brand]);

export async function read(brand: BrandId): Promise<{ v: number; state: State }> { await ensureSeed(brand); const c = await sync(await db(), brand); return { v: c.seq, state: c.state }; }
export async function version(brand: BrandId): Promise<number> { return Number((await (await db()).query('select coalesce(max(seq), 0) m from events where brand = $1', [brand])).rows[0].m); }

export interface Result { id: string; ok: boolean; text?: string; error?: string }
export type Incoming = { id: string; type: string; payload: any; at?: string; via?: 'jarvis' };

export async function write(brand: BrandId, user: User, incoming: Incoming[]): Promise<{ v: number; state: State; results: Result[] }> {
  if (!user.brands.includes(brand)) throw new DomainError('Tu n’as pas accès à cet espace');
  await ensureSeed(brand);
  const d = await db(), results: Result[] = [];
  try {
    const out = await d.tx(async (q) => {
      await lock(q, brand);
      const c = await sync(q, brand);
      const next: Cache = { ...c, events: [...c.events], undone: new Set(c.undone), ids: new Set(c.ids) }; (next as any).epoch = (c as any).epoch;
      for (const x of incoming) {
        // Un double envoi (réseau coupé, double appui) ne compte qu'une fois.
        if (next.ids.has(x.id)) { results.push({ id: x.id, ok: true, text: next.state.log.find((l) => l.id === x.id)?.text }); continue; }
        try {
          const now = Date.now(), at = x.at && Math.abs(now - Date.parse(x.at)) < 14 * 864e5 ? new Date(Math.min(now, Date.parse(x.at))).toISOString() : new Date().toISOString();
          if (x.type === 'undo') {
            const target = next.events.find((e) => e.id === x.payload?.target), entry = next.state.log.find((l) => l.id === target?.id);
            if (!target || next.undone.has(target.id)) throw new DomainError('Déjà annulé');
            if (user.role !== 'manager' && target.by !== user.id) throw new DomainError('Tu ne peux annuler que tes propres actions');
            if (entry?.locked) throw new DomainError('Une facture émise ne s’annule pas : fais un avoir');
            const undone = new Set(next.undone).add(target.id);
            let st: State;
            try { st = replay(brand, next.events, undone); } catch (e) { if (e instanceof DomainError) throw new DomainError(`Impossible : une action plus récente en dépend (${e.message})`); throw e; }
            const a: Action = { id: x.id, type: 'undo', payload: { target: target.id }, at, by: user.id, via: x.via };
            next.seq = await insert(q, brand, a); next.events.push(a); next.ids.add(a.id); next.undone = undone; next.state = st;
            results.push({ id: x.id, ok: true, text: `Annulé : ${entry?.text ?? ''}` }); continue;
          }
          const payload = check(x.type, x.payload, user.role);
          if (user.role === 'livreur') guardDriver(next.state, user, x.type, payload);
          const a: Action = { id: x.id, type: x.type, payload, at, by: user.id, via: x.via };
          const st = structuredClone(next.state), text = applyMut(st, a);
          next.seq = await insert(q, brand, a); next.events.push(a); next.ids.add(a.id); next.state = st;
          results.push({ id: x.id, ok: true, text });
        } catch (e) { if (!(e instanceof DomainError)) throw e; results.push({ id: x.id, ok: false, error: e.message }); }
      }
      return next;
    });
    cache.set(brand, out); return { v: out.seq, state: out.state, results };
  } catch (e) { cache.delete(brand); throw e; }
}

/** Le livreur agit sur sa tournée et ses tâches, pas sur celles des autres. */
function guardDriver(s: State, u: User, type: string, p: any): void {
  if (type === 'batch') return p.actions.forEach((x: any) => guardDriver(s, u, x.type, x.payload));
  const no = () => { throw new DomainError('Ce n’est pas ta tournée'); };
  if (p.driverId && p.driverId !== u.id) no();
  if (type === 'stop.plan') { p.driverId = u.id; return; }
  if (type.startsWith('stop.') && s.stops[p.id] && s.stops[p.id].driverId !== u.id) no();
  if (type === 'route.order') p.ids.forEach((i: string) => { if (s.stops[i]?.driverId !== u.id) no(); });
  if (type === 'client.save') { if (p.id && s.clients[p.id]) { for (const k of Object.keys(p)) if (!['id', 'lat', 'lng', 'img', 'phone', 'address'].includes(k)) throw new DomainError('Demande au manager pour changer cette fiche'); } else p.mode = p.mode === 'depot' ? 'depot' : 'direct'; }
  if (type.startsWith('task.')) { if (p.id && s.tasks[p.id] && s.tasks[p.id].who !== u.id) throw new DomainError('Cette tâche n’est pas à toi'); if (type === 'task.save') p.who = u.id; }
}

export async function resetDemo() {
  if (!isDemo()) throw new DomainError('Seulement en mode démo');
  const d = await db();
  await d.tx(async (q) => {
    for (const b of Object.keys(BRANDS) as BrandId[]) {
      await lock(q, b);
      await q.query('delete from events where brand = $1', [b]); await q.query('delete from chat where brand = $1', [b]); await q.query('delete from files where brand = $1', [b]);
      await q.query('delete from kv where k = $1', [`seeded:${b}`]); await kvSet(`epoch:${b}`, Date.now(), q);
    }
  });
  cache.clear();
}
export const seededOn = (b: BrandId) => kvGet<string>(`seeded:${b}`);
