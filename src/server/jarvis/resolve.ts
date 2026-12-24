import { z } from 'zod';
import { defs } from '@/domain/actions';
import type { Role, State, User } from '@/domain/types';
import { DomainError } from '@/domain/types';
import { invoiceTotal, clientName } from '@/domain/select';
import { dt, match, norm, sayDay } from '@/domain/util';

/**
 * Pont entre les actions de l'application et les outils du modèle.
 * Le modèle parle en noms et en dinars ; l'application en identifiants et en millimes.
 */
type J = any;
export const toolName = (t: string) => t.replace('.', '_');
export const actionOf = (t: string) => Object.keys(defs).find((k) => toolName(k) === t);
const REF: Record<string, string> = { product: 'produit', client: 'client', material: 'matière', stop: 'passage', task: 'tâche', driver: 'livreur', user: 'personne', invoice: 'facture', purchase: 'achat' };

const cache = new Map<string, J>();
const schemaOf = (type: string): J => { let j = cache.get(type); if (!j) { j = z.toJSONSchema((defs as any)[type].schema, { io: 'input' }); cache.set(type, j); } return j; };

/** Schéma JSON présenté au modèle : champs techniques retirés, montants en DT. */
function forModel(j: J): J {
  if (Array.isArray(j)) return j.map(forModel);
  if (!j || typeof j !== 'object') return j;
  if (j.money) return { type: 'number', description: `${j.description ? j.description + ', ' : ''}en DT (ex. 5.5)` };
  if (j.ref) return { type: 'string', description: `${j.description ? j.description + ', ' : ''}id ou nom exact (${REF[j.ref]})${j.auto ? ' ; omettre pour créer' : ''}` };
  if (j.anyOf) {
    const real = j.anyOf.filter((x: J) => x.type !== 'null'), nullable = real.length < j.anyOf.length;
    if (real.length === 1) { const r = forModel({ ...real[0], ...(j.description ? { description: j.description } : {}) }); return nullable && typeof r.type === 'string' ? { ...r, type: [r.type, 'null'] } : r; }
  }
  const out: J = {};
  for (const [k, v] of Object.entries(j)) {
    if (['$schema', 'additionalProperties', 'pattern', 'maxLength', 'minLength', 'maximum', 'exclusiveMinimum', 'minimum', 'maxItems', 'auto', 'hide', 'format'].includes(k)) continue;
    if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v as J).filter(([, x]: any) => !x.hide && !(x.auto && !x.ref)).map(([n, x]) => [n, forModel(x)]));
    else if (k === 'items') out.items = forModel(v);
    else out[k] = v;
  }
  if (out.required) out.required = out.required.filter((r: string) => out.properties?.[r]);
  return out;
}
export const actionTools = (role: Role) => Object.entries(defs).filter(([, d]) => !d.hidden && d.roles.includes(role)).map(([t, d]) => ({ type: 'function' as const, name: toolName(t), description: d.desc + (d.sensitive ? ' [demande une confirmation à l’écran]' : ''), parameters: forModel(schemaOf(t)) }));
export const formSchema = (type: string) => { const j = forModel(schemaOf(type)); const p = { ...j.properties }; return { type: 'object', properties: p }; };

function find(kind: string, v: string, s: State, team: User[], today: string): string {
  const pick = <T,>(items: T[], id: (x: T) => string, name: (x: T) => string): string => {
    const byId = items.find((x) => id(x) === v); if (byId) return id(byId);
    const exact = items.filter((x) => norm(name(x)) === norm(v)); if (exact.length === 1) return id(exact[0]);
    const near = exact.length ? exact : items.filter((x) => match(v, name(x))); if (near.length === 1) return id(near[0]);
    throw new DomainError(near.length ? `Plusieurs ${REF[kind]}s possibles pour « ${v} » : ${near.slice(0, 6).map((x) => `${name(x)} [${id(x)}]`).join(' ; ')}` : `Aucun ${REF[kind]} ne correspond à « ${v} »`);
  };
  const live = <T extends { archived?: boolean }>(o: Record<string, T>) => { const a = Object.values(o); return a.filter((x) => !x.archived).length ? a.filter((x) => !x.archived || (x as any).id === v) : a; };
  switch (kind) {
    case 'product': return pick(live(s.products), (x) => x.id, (x) => x.name);
    case 'client': return pick(live(s.clients), (x) => x.id, (x) => x.name);
    case 'material': return pick(live(s.materials), (x) => x.id, (x) => x.name);
    case 'driver': return pick(team.filter((u) => u.role === 'livreur'), (x) => x.id, (x) => x.name);
    case 'user': return pick(team, (x) => x.id, (x) => x.name);
    case 'invoice': return pick(Object.values(s.invoices), (x) => x.id, (x) => x.number ?? `brouillon ${clientName(s, x.clientId)} ${dt(invoiceTotal(x))}`);
    case 'purchase': return pick(Object.values(s.purchases), (x) => x.id, (x) => `${x.supplier} ${x.label ?? ''} ${x.date}`);
    case 'task': return pick(Object.values(s.tasks).filter((t) => !t.done || t.id === v), (x) => x.id, (x) => x.title);
    case 'stop': { const all = Object.values(s.stops).filter((x) => x.id === v || (x.status === 'prevu' && x.date >= today)); return pick(all, (x) => x.id, (x) => `${clientName(s, x.clientId)} ${sayDay(x.date, today)}`); }
  }
  return v;
}

/** Remet la réponse du modèle au format de l'application. */
export function normalize(type: string, args: J, s: State, team: User[], today: string, opt: { lenient?: boolean } = {}): J {
  const walk = (j: J, v: J): J => {
    if (v === undefined || v === null) return v;
    if (j.anyOf) return walk(j.anyOf.find((x: J) => x.type !== 'null') ?? j, v);
    if (j.money) { const n = typeof v === 'string' ? Number(v.replace(',', '.').replace(/[^\d.-]/g, '')) : v; return Number.isFinite(n) ? Math.round(n * 1000) : undefined; }
    if (j.ref) { if (opt.lenient) { try { return find(j.ref, String(v), s, team, today); } catch { return undefined; } } return find(j.ref, String(v), s, team, today); }
    if (j.type === 'array' && Array.isArray(v)) return v.map((x) => walk(j.items, x));
    if (j.type === 'object' && typeof v === 'object') {
      const out: J = {};
      for (const [k, x] of Object.entries(j.properties ?? {}) as [string, J][]) {
        if (x.auto && !x.ref) { if ((j.required ?? []).includes(k)) out[k] = crypto.randomUUID(); continue; }
        if (x.hide) continue;
        const r = walk(x, v[k]); if (r !== undefined) out[k] = r;
      }
      return out;
    }
    if ((j.type === 'number' || j.type === 'integer') && typeof v === 'string') return Number(v.replace(',', '.'));
    return v;
  };
  const j = schemaOf(type), out = walk(j, args ?? {});
  // « Il a payé 500 » veut dire aujourd'hui : une date obligatoire absente vaut le jour même.
  if (!opt.lenient && out && out.date === undefined && (j.required ?? []).includes('date')) out.date = today;
  return out;
}
