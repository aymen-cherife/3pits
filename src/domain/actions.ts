import { z } from 'zod';
import type { Action, Client, Id, Invoice, InvoiceLine, Line, Material, PricedLine, Product, Role, State, Stop, Task } from './types';
import { DomainError } from './types';
import { byRoad, cashHeld, childrenOf, clientName, invoiceTotal, linesTTC, priceFor, rootOf, SLOT, stopsOn, timeline, toMin } from './select';
import { addDays, dayOf, dt, merge, plural, qty, sayDay, shortDay, slug, units } from './util';

/**
 * Toutes les écritures de l'application passent par ce fichier.
 * L'écran, Jarvis et les imports appellent les mêmes actions, avec les mêmes contrôles.
 * Une action est un événement : l'état se recalcule en les rejouant, ce qui donne
 * l'historique, l'annulation et le hors-ligne sans travail supplémentaire.
 */

// ── Champs. Les métadonnées servent à Jarvis : `auto` = généré, `money` = converti en DT, `ref` = nom accepté.
const auto = z.string().min(1).max(80).meta({ auto: true });
const ref = (kind: string, d?: string) => z.string().min(1).max(120).meta({ ref: kind, ...(d ? { description: d } : {}) });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).meta({ description: 'AAAA-MM-JJ' });
const time = z.string().regex(/^\d{2}:\d{2}$/).meta({ description: 'HH:MM' });
const money = z.number().int().min(0).max(1e10).meta({ money: true });
const text = (n = 300) => z.string().trim().max(n);
const q = z.number().positive().max(1e6);
const line = z.object({ p: ref('product'), q });
const lines = z.array(line).max(100);
const mline = z.object({ m: ref('material'), q });
const method = z.enum(['especes', 'cheque', 'virement', 'traite', 'retenue']).meta({ description: 'retenue = retenue à la source' });
const contact = z.object({ name: text(80), role: text(60).optional(), phone: text(30).optional() });

type Ctx = { s: State; id: Id; at: string; by: Id; day: string };
interface Def<S extends z.ZodType> {
  schema: S; roles: Role[]; desc: string;
  /** Jarvis doit faire confirmer avant d'exécuter. */
  sensitive?: boolean;
  /** Ne peut pas être annulée : on corrige par une autre opération. */
  locked?: boolean;
  /** Invisible pour Jarvis. */
  hidden?: boolean;
  run: (p: z.infer<S>, c: Ctx) => string | { text: string; refs?: Id[] };
}
const def = <S extends z.ZodType>(d: Def<S>) => d as unknown as Def<z.ZodType>;

const M: Role[] = ['manager'], MD: Role[] = ['manager', 'livreur'], MC: Role[] = ['manager', 'comptable'], ALL: Role[] = ['manager', 'livreur', 'comptable'];

const fail = (m: string): never => { throw new DomainError(m); };
const need = <T>(x: T | undefined, what: string): T => x ?? fail(`${what} introuvable`);
const client = (s: State, id: Id) => need(s.clients[id], 'Client');
const product = (s: State, id: Id) => need(s.products[id], 'Produit');
const material = (s: State, id: Id) => need(s.materials[id], 'Matière');
const stopOf = (s: State, id: Id) => need(s.stops[id], 'Livraison');
const add = (o: Record<Id, number>, k: Id, n: number) => { const v = Math.round(((o[k] ?? 0) + n) * 1000) / 1000; if (v === 0) delete o[k]; else o[k] = v; };
export const lineText = (s: State, ls: Line[]) => ls.map((l) => `${qty(l.q)} ${s.products[l.p]?.name ?? '?'}`).join(', ');
const van = (s: State, d: Id) => (s.vans[d] ??= { stock: {} });
const route = (s: State, d: Id, date: string) => (s.routes[`${date}|${d}`] ??= { id: `${date}|${d}`, date, driverId: d, loads: [] });
const nextNo = (s: State, key: string) => (s.counters[key] = (s.counters[key] ?? 0) + 1);
const clean = <T extends object>(o: T) => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined || o[k] === null) delete o[k]; return o; };
const priced = (s: State, clientId: Id, ls: Line[]): PricedLine[] => ls.map((l) => ({ ...l, price: priceFor(s, clientId, l.p), tva: product(s, l.p).tva }));
const lastPos = (s: State, date: string, driverId?: Id) => Math.max(0, ...stopsOn(s, date, driverId).map((x) => x.pos)) + 1;
/** Met l'arrêt à sa place dans la tournée d'après l'heure posée. */
function placeAt(s: State, x: Stop) {
  const rest = stopsOn(s, x.date, x.driverId).filter((y) => y.id !== x.id), at = timeline(rest), t = toMin(x.time!), k = rest.findIndex((y) => y.status === 'prevu' && at.get(y.id)! + SLOT / 2 > t);
  rest.splice(k < 0 ? rest.length : k, 0, x); rest.forEach((y, i) => { y.pos = i + 1; });
}
const uniqueId = (o: Record<string, unknown>, base: string) => { let id = base || 'x', n = 2; while (o[id]) id = `${base}-${n++}`; return id; };

function consume(s: State, productId: Id, n: number) {
  const r = s.settings.recipes ? s.recipes[productId] : undefined;
  if (r?.yield) for (const i of r.items) if (s.materials[i.m]) s.materials[i.m].stock = Math.round((s.materials[i.m].stock - (i.q * n) / r.yield) * 1000) / 1000;
}

const productFields = {
  name: text(120).min(1), cat: text(60).optional(), price: money.meta({ money: true, description: 'prix de base hors taxe' }).optional(), tva: z.number().min(0).max(100).optional(),
  sku: text(40).optional(), barcode: text(40).optional(), img: text(200).optional(), desc: text(1200).optional(), ingredients: text(1200).optional(),
  weight: text(40).optional(), shelfDays: z.number().int().min(0).max(3650).optional().meta({ description: 'durée de conservation en jours' }),
  low: z.number().min(0).optional().meta({ description: "seuil d'alerte de stock" }), cost: money.optional().meta({ money: true, description: 'coût de revient saisi à la main' }),
};
const clientFields = {
  name: text(120).min(1), kind: z.enum(['enseigne', 'magasin', 'epicerie', 'pro']).optional().meta({ description: "enseigne = la chaîne (MG), magasin = un point de vente d'une chaîne, epicerie = petit commerce, pro = entreprise ou hôtel" }),
  parent: ref('client', "enseigne à laquelle appartient ce magasin").nullish(), mode: z.enum(['commande', 'depot', 'direct']).optional().meta({ description: 'commande = il appelle ; depot = on laisse et il paie le vendu ; direct = il achète sur place' }),
  area: text(80).optional(), address: text(200).optional(), phone: text(30).optional(), email: text(120).optional(), lat: z.number().optional(), lng: z.number().optional(),
  contacts: z.array(contact).max(20).optional(), note: text(1000).optional(), driverNote: text(300).optional().meta({ description: 'consigne affichée au livreur devant ce client' }),
  terms: z.number().int().min(0).max(365).optional().meta({ description: 'délai de paiement en jours' }), mf: text(40).optional().meta({ description: 'matricule fiscal' }),
  every: z.number().int().min(1).max(365).nullish().meta({ description: 'rythme de passage habituel en jours' }), img: text(200).optional(),
};
const materialFields = { name: text(80).min(1), unit: text(12).optional(), low: z.number().min(0).optional(), price: money.optional().meta({ money: true, description: 'prix pour une unité' }), supplier: text(80).optional() };

function saveProduct(s: State, id: Id, p: any) {
  const old = s.products[id];
  const { id: _, stock, ...f } = clean({ ...p });
  s.products[id] = Object.assign({ cat: 'Autres', price: 0, tva: s.settings.tva, low: 0 }, old, f, { id }) as Product;
  return !old;
}
function saveClient(s: State, id: Id, p: any, c: Ctx) {
  const old = s.clients[id];
  const parent = p.parent === null ? undefined : p.parent ?? old?.parent;
  if (parent) { client(s, parent); if (parent === id || s.clients[parent].parent) fail('Une enseigne ne peut pas dépendre d’une autre'); if (old && childrenOf(s, id).length) fail(`${old.name} a déjà ses propres magasins`); }
  const { id: _, ...f } = p;
  const base: Client = { id, name: '', kind: parent ? 'magasin' : 'epicerie', mode: 'commande', contacts: [], terms: 0, prices: {}, createdAt: c.day };
  s.clients[id] = clean({ ...base, ...old, ...clean({ ...f, every: f.every ?? (f.every === null ? undefined : old?.every) }), parent, id }) as Client;
  if (p.every === null) delete s.clients[id].every;
  return !old;
}

export const defs = {
  'product.save': def({
    roles: M, desc: 'Créer ou modifier un produit fini. Sans id : création. Ne donner que les champs connus ou à changer.',
    schema: z.object({ id: ref('product').optional().meta({ ref: 'product', auto: true }), ...productFields, name: productFields.name.optional() }),
    run: (p, { s, id }) => {
      const pid = p.id ?? id, old = s.products[pid];
      if (!old && !p.name) fail('Il faut un nom');
      const before = old?.price;
      const created = saveProduct(s, pid, p), n = s.products[pid];
      return { text: created ? `Produit ajouté : ${n.name}` : before !== n.price ? `${n.name} : prix ${dt(before!)} → ${dt(n.price)} HT` : `${n.name} modifié`, refs: [pid] };
    },
  }),
  'product.archive': def({
    roles: M, sensitive: true, desc: 'Retirer un produit du catalogue (il reste dans l’historique), ou le remettre.', schema: z.object({ id: ref('product'), archived: z.boolean() }),
    run: (p, { s }) => { product(s, p.id).archived = p.archived; return { text: `${s.products[p.id].name} ${p.archived ? 'retiré du catalogue' : 'remis au catalogue'}`, refs: [p.id] }; },
  }),
  'client.save': def({
    roles: MD, desc: 'Créer ou modifier un client. Sans id : création. Ne donner que les champs connus ou à changer.',
    schema: z.object({ id: ref('client').optional().meta({ ref: 'client', auto: true }), ...clientFields, name: clientFields.name.optional() }),
    run: (p, c) => {
      const cid = p.id ?? c.id; if (!c.s.clients[cid] && !p.name) fail('Il faut un nom');
      const created = saveClient(c.s, cid, p, c);
      return { text: `${created ? 'Client ajouté : ' : ''}${c.s.clients[cid].name}${created ? '' : ' modifié'}`, refs: [cid] };
    },
  }),
  'client.archive': def({
    roles: M, sensitive: true, desc: 'Archiver un client avec lequel on ne travaille plus, ou le réactiver.', schema: z.object({ id: ref('client'), archived: z.boolean() }),
    run: (p, { s }) => { client(s, p.id).archived = p.archived; return { text: `${s.clients[p.id].name} ${p.archived ? 'archivé' : 'réactivé'}`, refs: [p.id] }; },
  }),
  'client.price': def({
    roles: M, desc: "Prix négocié hors taxe d'un produit pour un client. Sur une enseigne, il vaut pour tous ses magasins. null = revenir au prix normal.",
    schema: z.object({ clientId: ref('client'), productId: ref('product'), price: money.nullable() }),
    run: (p, { s }) => {
      const c = client(s, p.clientId), pr = product(s, p.productId);
      if (p.price === null) delete c.prices[p.productId]; else c.prices[p.productId] = p.price;
      return { text: p.price === null ? `${c.name} : ${pr.name} revient au prix normal` : `${c.name} : ${pr.name} à ${dt(p.price)} HT`, refs: [c.id, pr.id] };
    },
  }),

  'stop.plan': def({
    roles: MD, desc: "Prévoir un passage chez un client un jour donné. Avec des lignes : une commande à livrer. Sans ligne : un simple passage de tournée. special = grosse commande exceptionnelle (coffrets d'entreprise).",
    schema: z.object({ id: auto, clientId: ref('client'), date: day, driverId: ref('driver').optional(), lines, time: time.optional().meta({ description: 'heure prévue du passage' }), promise: time.optional().meta({ description: 'heure promise HH:MM' }), note: text().optional(), special: z.boolean().optional(), adhoc: z.boolean().optional().meta({ hide: true }) }),
    run: (p, c) => {
      const { s } = c, cl = client(s, p.clientId);
      if (cl.kind === 'enseigne' && childrenOf(s, cl.id).length) fail(`Quel magasin ${cl.name} ?`);
      if (s.stops[p.id]) fail('Déjà enregistré');
      const ls = merge(p.lines); ls.forEach((l) => product(s, l.p));
      s.stops[p.id] = clean({ id: p.id, clientId: p.clientId, date: p.date, driverId: p.driverId, planned: ls, pos: lastPos(s, p.date, p.driverId), time: p.time, promise: p.promise, note: p.note, special: p.special, adhoc: p.adhoc, status: 'prevu', createdAt: c.at } as Stop);
      if (p.time) placeAt(s, s.stops[p.id]);
      return { text: ls.length ? `${cl.name} ${sayDay(p.date, c.day)} : ${lineText(s, ls)}` : `Passage chez ${cl.name} ${sayDay(p.date, c.day)}`, refs: [p.id, cl.id] };
    },
  }),
  'stop.update': def({
    roles: MD, desc: 'Modifier un passage prévu : jour, livreur, quantités (la liste complète remplace l’ancienne), heure, note.',
    schema: z.object({ id: ref('stop'), date: day.optional(), driverId: ref('driver').optional(), lines: lines.optional(), time: time.nullish().meta({ description: 'heure prévue du passage, null = à la suite des autres' }), promise: time.nullish(), note: text().nullish(), special: z.boolean().optional() }),
    run: (p, c) => {
      const { s } = c, x = stopOf(s, p.id); if (x.status === 'fait') fail('Cette livraison est déjà faite');
      const n = clientName(s, x.clientId), out: string[] = [];
      if ((p.date && p.date !== x.date) || (p.driverId && p.driverId !== x.driverId)) {
        x.pos = lastPos(s, p.date ?? x.date, p.driverId ?? x.driverId); if (p.date && p.date !== x.date) out.push(`déplacé à ${sayDay(p.date, c.day)}`); if (p.driverId && p.driverId !== x.driverId) out.push('livreur changé');
        x.date = p.date ?? x.date; x.driverId = p.driverId ?? x.driverId; x.status = 'prevu'; if (x.time && p.time === undefined) placeAt(s, x);
      }
      if (p.time !== undefined) { x.time = p.time ?? undefined; if (p.time) { placeAt(s, x); out.push(`vers ${p.time}`); } }
      if (p.lines) { p.lines.forEach((l) => product(s, l.p)); x.planned = merge(p.lines); out.push(x.planned.length ? lineText(s, x.planned) : 'sans commande'); }
      if (p.promise !== undefined) { x.promise = p.promise ?? undefined; out.push(p.promise ? `promis pour ${p.promise}` : 'sans heure'); }
      if (p.note !== undefined) { x.note = p.note || undefined; out.push('note mise à jour'); }
      if (p.special !== undefined) x.special = p.special;
      return { text: `${n} : ${out.join(', ') || 'modifié'}`, refs: [x.id, x.clientId] };
    },
  }),
  'stop.cancel': def({
    roles: M, desc: 'Annuler un passage ou une commande pas encore livrée.', schema: z.object({ id: ref('stop') }),
    run: (p, { s }) => { const x = stopOf(s, p.id); if (x.status === 'fait') fail('Déjà livré : corrige par un retour ou un avoir'); x.status = 'annule'; return { text: `${clientName(s, x.clientId)} : livraison annulée`, refs: [x.id, x.clientId] }; },
  }),
  'route.order': def({
    roles: MD, desc: "Changer l'ordre des arrêts d'une tournée : ids des arrêts dans le nouvel ordre.", schema: z.object({ date: day, driverId: ref('driver'), ids: z.array(ref('stop')).min(1).max(100) }),
    run: (p, { s }) => { const was = stopsOn(s, p.date, p.driverId)[0]?.id; p.ids.forEach((id, i) => { const x = stopOf(s, id); if (x.date === p.date) x.pos = i + 1; });
      // Une heure posée qui contredit le nouvel ordre ne vaut plus rien.
      const road = p.ids.map((id) => s.stops[id]).filter((x) => x.date === p.date && x.status === 'prevu' && x.time);
      road.forEach((x, i) => { if (road.some((y, k) => (k < i ? y.time! > x.time! : y.time! < x.time!)) || (p.ids[0] === x.id && was !== x.id)) delete x.time; }); return { text: 'Ordre de la tournée changé', refs: p.ids }; },
  }),
  'van.load': def({
    roles: MD, desc: 'Charger des produits du dépôt dans le van du livreur.', schema: z.object({ driverId: ref('driver'), date: day, lines: lines.min(1) }),
    run: (p, c) => {
      const { s } = c, ls = merge(p.lines), v = van(s, p.driverId);
      for (const l of ls) { product(s, l.p); add(s.stock, l.p, -l.q); add(v.stock, l.p, l.q); }
      v.date = p.date; v.loadedAt = c.at;
      const no = `BS-${p.date.slice(0, 4)}-${String(nextNo(s, `BS-${p.date.slice(0, 4)}`)).padStart(4, '0')}`;
      route(s, p.driverId, p.date).loads.push({ at: c.at, lines: ls, paper: no });
      return `Van chargé : ${plural(units(ls), 'article')}`;
    },
  }),
  'stop.done': def({
    roles: MD, desc: "Passage effectué. delivered = ce que le client a gardé. Client en dépôt : counted = ce qui restait en rayon à l'arrivée (le vendu est calculé). returned = repris, bad = abîmé ou périmé. paid = argent reçu sur place.",
    schema: z.object({ id: ref('stop'), delivered: lines, counted: z.array(z.object({ p: ref('product'), q: z.number().min(0) })).optional(), returned: z.array(z.object({ p: ref('product'), q, bad: z.boolean().optional() })).optional(), paid: z.object({ amount: money, method }).optional(), note: text().optional() }),
    run: (p, c) => {
      const { s } = c, x = stopOf(s, p.id), cl = client(s, x.clientId);
      if (x.status === 'fait') fail(`${cl.name} est déjà validé`);
      if (x.status === 'annule') fail('Cette livraison a été annulée');
      const delivered = merge(p.delivered), returned = p.returned ?? [], counted = p.counted;
      const driver = x.driverId ?? c.by; x.driverId = driver;
      const v = van(s, driver);
      for (const l of delivered) {
        product(s, l.p);
        // La réalité gagne : ce qui n'était pas noté dans le van sort directement du dépôt.
        const have = Math.max(0, v.stock[l.p] ?? 0), fromVan = Math.min(have, l.q);
        add(v.stock, l.p, -fromVan); add(s.stock, l.p, -(l.q - fromVan));
      }
      for (const l of returned) if (!l.bad) add(v.stock, l.p, l.q);
      let sold: PricedLine[];
      if (cl.mode === 'depot') {
        const sh = (s.shelf[cl.id] ??= {});
        const seen: Line[] = [];
        for (const k of counted ?? []) { const was = sh[k.p] ?? 0; if (was - k.q > 0) seen.push({ p: k.p, q: was - k.q }); sh[k.p] = k.q; }
        for (const l of returned) add(sh, l.p, -l.q);
        for (const l of delivered) add(sh, l.p, l.q);
        for (const [k, n] of Object.entries(sh)) if (n <= 0) delete sh[k];
        sold = priced(s, cl.id, seen);
      } else sold = priced(s, cl.id, merge([...delivered, ...returned.map((l) => ({ p: l.p, q: -l.q }))]));
      const at = dayOf(c.at);
      // Validé le lendemain matin : le passage reste au jour où il a eu lieu.
      if (x.date > at) x.date = at;
      const skipped = stopsOn(s, x.date, driver).filter((y) => y.status === 'prevu' && y.id !== x.id && byRoad(y, x) < 0).map((y) => clientName(s, y.clientId));
      x.status = 'fait';
      x.result = clean({ at: c.at, by: c.by, delivered, counted, returned, sold, paid: p.paid?.amount ? p.paid : undefined, note: p.note || undefined, ahead: skipped.length ? skipped : undefined });
      const missing = x.planned.flatMap((l) => { const d = delivered.find((y) => y.p === l.p)?.q ?? 0; return d < l.q ? [{ p: l.p, q: l.q - d }] : []; });
      if (missing.length) x.rest = 'ouvert';
      if (p.paid?.amount) s.payments[`${x.id}:p`] = { id: `${x.id}:p`, clientId: cl.id, amount: p.paid.amount, method: p.paid.method, date: at, stopId: x.id, driverId: driver };
      const due = linesTTC(sold);
      return { text: [`${cl.name} : ${delivered.length ? `${plural(units(delivered), 'article')} livré${units(delivered) > 1 ? 's' : ''}` : 'passage fait'}`, cl.mode === 'depot' && sold.length ? `${qty(units(sold))} vendus (${dt(due)})` : '', p.paid?.amount ? `${dt(p.paid.amount)} reçus` : '', missing.length ? `manque ${lineText(s, missing)}` : ''].filter(Boolean).join(', '), refs: [x.id, cl.id] };
    },
  }),
  'stop.closed': def({
    roles: MD, desc: 'Client fermé ou absent : le passage est reporté à un autre jour, ou rendu au manager (sans date).', schema: z.object({ id: ref('stop'), date: day.optional(), newId: auto }),
    run: (p, c) => {
      const { s } = c, x = stopOf(s, p.id); if (x.status !== 'prevu') fail('Ce passage est déjà traité');
      x.status = 'ferme';
      if (p.date) s.stops[p.newId] = { ...x, id: p.newId, date: p.date, status: 'prevu', pos: lastPos(s, p.date, x.driverId), fromId: x.id, createdAt: c.at };
      return { text: `${clientName(s, x.clientId)} fermé${p.date ? `, reporté à ${sayDay(p.date, c.day)}` : ', à replanifier'}`, refs: [x.id, x.clientId] };
    },
  }),
  'stop.rest': def({
    roles: M, desc: "Décider du reste d'une livraison partielle : le livrer plus tard (avec date) ou laisser tomber.", schema: z.object({ id: ref('stop'), date: day.optional().meta({ description: 'date de livraison du reste ; omettre pour abandonner le reste' }), newId: auto }),
    run: (p, c) => {
      const { s } = c, x = stopOf(s, p.id); if (x.rest !== 'ouvert') fail('Il ne reste rien à livrer');
      x.rest = p.date ? 'reporte' : 'abandonne';
      const left = restOf(x), n = clientName(s, x.clientId);
      if (p.date) s.stops[p.newId] = { id: p.newId, clientId: x.clientId, date: p.date, driverId: x.driverId, planned: left, pos: lastPos(s, p.date, x.driverId), status: 'prevu', fromId: x.id, createdAt: c.at };
      return { text: p.date ? `${n} : le reste ${sayDay(p.date, c.day)} (${lineText(s, left)})` : `${n} : on laisse tomber le reste`, refs: [x.id, x.clientId] };
    },
  }),
  'van.back': def({
    roles: MD, desc: "Le livreur est rentré : ce qui reste dans le van retourne au dépôt. counted = ce qu'il a compté ; cash = espèces remises.",
    schema: z.object({ driverId: ref('driver'), date: day, counted: z.array(z.object({ p: ref('product'), q: z.number().min(0) })), cash: money.optional() }),
    run: (p, c) => {
      const { s } = c, v = van(s, p.driverId), gap: Line[] = [];
      const seen = new Map(p.counted.map((l) => [l.p, l.q]));
      for (const k of new Set([...Object.keys(v.stock), ...seen.keys()])) {
        const expected = v.stock[k] ?? 0, got = seen.get(k) ?? 0;
        if (got) add(s.stock, k, got);
        if (got !== expected) gap.push({ p: k, q: got - expected });
      }
      v.stock = {}; delete v.loadedAt;
      const held = cashHeld(s, p.driverId), cash = p.cash ?? 0;
      if (cash) s.handovers.push({ driverId: p.driverId, amount: cash, date: p.date });
      route(s, p.driverId, p.date).back = { at: c.at, gap, cash: held - cash };
      return `Retour au dépôt : ${plural(units(p.counted), 'article')}${cash ? `, ${dt(cash)} remis` : ''}${gap.length ? `, écart de ${qty(units(gap))}` : ', compte juste'}`;
    },
  }),
  'route.solve': def({
    roles: M, desc: "Classer l'écart de comptage d'un retour de tournée : perdu, ou erreur de comptage (remis au stock).", schema: z.object({ driverId: ref('driver'), date: day, lost: z.boolean() }),
    run: (p, { s }) => {
      const b = s.routes[`${p.date}|${p.driverId}`]?.back; if (!b?.gap.length || b.solved) fail('Pas d’écart à régler');
      b!.solved = true; if (!p.lost) for (const l of b!.gap) add(s.stock, l.p, -l.q);
      return p.lost ? 'Écart de tournée classé en perte' : 'Écart corrigé dans le stock';
    },
  }),
  'cash.handover': def({
    roles: M, desc: 'Le livreur remet au bureau les espèces reçues.', schema: z.object({ driverId: ref('driver'), amount: money, date: day }),
    run: (p, { s }) => { s.handovers.push({ driverId: p.driverId, amount: p.amount, date: p.date }); return `${dt(p.amount)} remis par le livreur`; },
  }),

  'stock.move': def({
    roles: M, desc: "Corriger le stock d'un produit fini. mode add = ajouter q, remove = retirer q, set = le total devient q. Pour une fabrication, utiliser production.done. reason retour : un client rapporte (préciser clientId).",
    schema: z.object({ productId: ref('product'), mode: z.enum(['add', 'remove', 'set']), q: z.number().min(0).max(1e6), reason: z.enum(['achat', 'retour', 'casse', 'cadeau', 'recomptage', 'autre']), clientId: ref('client').optional(), note: text().optional() }),
    run: (p, { s }) => {
      const pr = product(s, p.productId), before = s.stock[p.productId] ?? 0, d = p.mode === 'set' ? p.q - before : p.mode === 'add' ? p.q : -p.q;
      add(s.stock, p.productId, d);
      if (p.reason === 'retour' && p.clientId) { const sh = s.shelf[client(s, p.clientId).id]; if (sh?.[p.productId]) { sh[p.productId] = Math.max(0, sh[p.productId] - p.q); if (!sh[p.productId]) delete sh[p.productId]; } }
      return { text: `${pr.name} : ${d >= 0 ? '+' : '−'}${qty(Math.abs(d))} (${p.reason}${p.clientId ? ' ' + s.clients[p.clientId].name : ''}), total ${qty(s.stock[p.productId] ?? 0)}`, refs: [pr.id, ...(p.clientId ? [p.clientId] : [])] };
    },
  }),
  'production.done': def({
    roles: M, desc: 'Fabrication terminée : ajoute les produits finis au stock (et retire les matières si les recettes sont actives).',
    schema: z.object({ id: auto, productId: ref('product'), q, date: day, taskId: ref('task').optional() }),
    run: (p, c) => {
      const { s } = c, pr = product(s, p.productId);
      add(s.stock, p.productId, p.q); consume(s, p.productId, p.q);
      const lot = `${p.date.slice(2).replace(/-/g, '')}-${String(nextNo(s, `L${p.date}`)).padStart(2, '0')}`;
      s.batches.push(clean({ id: p.id, productId: p.productId, q: p.q, date: p.date, lot, expires: pr.shelfDays ? addDays(p.date, pr.shelfDays) : undefined }));
      if (p.taskId && s.tasks[p.taskId]) s.tasks[p.taskId].done = p.date;
      return { text: `Fabriqué : ${qty(p.q)} ${pr.name}, total ${qty(s.stock[p.productId] ?? 0)}`, refs: [pr.id] };
    },
  }),
  'recipe.save': def({
    roles: M, desc: "Recette d'un produit : matières nécessaires pour fabriquer `yield` unités.", schema: z.object({ productId: ref('product'), yield: z.number().positive(), items: z.array(mline).max(60) }),
    run: (p, { s }) => { const pr = product(s, p.productId); p.items.forEach((i) => material(s, i.m)); if (p.items.length) s.recipes[pr.id] = { yield: p.yield, items: p.items }; else delete s.recipes[pr.id]; return { text: `Recette de ${pr.name} enregistrée`, refs: [pr.id] }; },
  }),
  'material.save': def({
    roles: M, desc: 'Créer ou modifier une matière première.', schema: z.object({ id: ref('material').optional().meta({ ref: 'material', auto: true }), ...materialFields, name: materialFields.name.optional(), stock: z.number().min(0).optional().meta({ description: 'stock de départ, seulement à la création' }) }),
    run: (p, { s, id }) => {
      const mid = p.id ?? id, old = s.materials[mid]; if (!old && !p.name) fail('Il faut un nom');
      const { stock, ...f } = clean({ ...p }) as any;
      s.materials[mid] = Object.assign({ unit: 'kg', low: 0, stock: stock ?? 0 }, old, f, { id: mid }) as Material;
      return { text: old ? `${s.materials[mid].name} modifié` : `Matière ajoutée : ${p.name}`, refs: [mid] };
    },
  }),
  'material.move': def({
    roles: M, desc: "Corriger le stock d'une matière première sans achat (comptage, consommation, perte).", schema: z.object({ materialId: ref('material'), mode: z.enum(['add', 'remove', 'set']), q: z.number().min(0) }),
    run: (p, { s }) => { const m = material(s, p.materialId), b = m.stock; m.stock = p.mode === 'set' ? p.q : p.mode === 'add' ? b + p.q : b - p.q; return { text: `${m.name} : ${qty(b)} → ${qty(m.stock)} ${m.unit}`, refs: [m.id] }; },
  }),
  'purchase.add': def({
    roles: MC, desc: "Achat fait ou récupéré. kind matiere : ajoute les matières au stock. kind frais : dépense (gasoil, loyer…) avec un label. total TTC ; 0 si le prix n'est pas encore connu.",
    schema: z.object({ id: auto, supplier: text(80), kind: z.enum(['matiere', 'frais']), label: text(120).optional(), lines: z.array(mline), total: money, tva: money.optional().meta({ money: true, description: 'montant de TVA inclus, si indiqué' }), date: day, paid: z.boolean(), file: text(80).optional().meta({ hide: true }), taskId: ref('task').optional() }),
    run: (p, c) => {
      const { s } = c;
      for (const l of p.lines) { const m = material(s, l.m); m.stock = Math.round((m.stock + l.q) * 1000) / 1000; if (p.supplier) m.supplier = p.supplier; }
      if (p.lines.length === 1 && p.total) material(s, p.lines[0].m).price = Math.round((p.total - (p.tva ?? 0)) / p.lines[0].q);
      const { taskId, ...rest } = p; s.purchases[p.id] = clean({ ...rest }) as any;
      if (taskId && s.tasks[taskId]) s.tasks[taskId].done = p.date;
      return { text: `${p.kind === 'frais' ? p.label || 'Frais' : p.lines.map((l) => `${qty(l.q)} ${s.materials[l.m].unit} de ${s.materials[l.m].name}`).join(', ') || p.label || 'Achat'}${p.supplier ? ` chez ${p.supplier}` : ''}${p.total ? `, ${dt(p.total)}` : ''}`, refs: [p.id, ...p.lines.map((l) => l.m)] };
    },
  }),
  'purchase.update': def({
    roles: MC, desc: "Compléter un achat : prix, TVA, payé, fournisseur, photo de facture.", schema: z.object({ id: ref('purchase'), supplier: text(80).optional(), label: text(120).optional(), total: money.optional(), tva: money.optional(), paid: z.boolean().optional(), file: text(80).optional().meta({ hide: true }) }),
    run: (p, { s }) => {
      const x = need(s.purchases[p.id], 'Achat'); Object.assign(x, clean({ ...p }));
      if (p.total && x.lines.length === 1 && s.materials[x.lines[0].m]) s.materials[x.lines[0].m].price = Math.round((x.total - (x.tva ?? 0)) / x.lines[0].q);
      return { text: `Achat ${x.supplier || x.label || ''} complété`, refs: [x.id] };
    },
  }),

  'invoice.create': def({
    roles: MC, desc: "Préparer un brouillon de facture : soit stopIds (livraisons faites, même enseigne), soit lines (facture libre ; price hors taxe, omis = prix du client). takeStock = sortir les produits du dépôt.",
    schema: z.object({ id: auto, clientId: ref('client'), stopIds: z.array(ref('stop')).optional(), lines: z.array(z.object({ p: ref('product').optional(), label: text(200).optional(), q, price: money.optional(), tva: z.number().optional() })).optional(), takeStock: z.boolean().optional(), date: day.optional(), note: text().optional() }),
    run: (p, c) => {
      const { s } = c, root = rootOf(s, client(s, p.clientId).id), stops = (p.stopIds ?? []).map((i) => stopOf(s, i));
      if (!stops.length && !p.lines?.length) fail('Rien à facturer');
      for (const x of stops) { if (x.status !== 'fait') fail(`${clientName(s, x.clientId)} n'est pas encore livré`); if (x.invoiceId) fail(`${clientName(s, x.clientId)} est déjà sur une facture`); if (rootOf(s, x.clientId) !== root) fail('Ces livraisons ne sont pas pour le même client'); }
      const ls: InvoiceLine[] = [];
      for (const x of stops) for (const l of x.result!.sold) {
        const same = ls.find((y) => y.p === l.p && y.price === l.price && y.tva === l.tva);
        if (same) same.q += l.q; else ls.push({ p: l.p, label: s.products[l.p].name, q: l.q, price: l.price, tva: l.tva });
      }
      for (const l of p.lines ?? []) { const pr = l.p ? product(s, l.p) : undefined; ls.push(clean({ p: l.p, label: l.label || pr?.name || 'Article', q: l.q, price: l.price ?? (l.p ? priceFor(s, p.clientId, l.p) : 0), tva: l.tva ?? pr?.tva ?? s.settings.tva })); }
      const date = p.date ?? c.day;
      s.invoices[p.id] = clean({ id: p.id, type: 'facture', clientId: root, stopIds: stops.map((x) => x.id), lines: ls, date, due: addDays(date, s.clients[root].terms), status: 'brouillon', timbre: s.settings.timbre, note: p.note, takeStock: stops.length ? undefined : p.takeStock } as Invoice);
      for (const x of stops) x.invoiceId = p.id;
      return { text: `Facture préparée pour ${s.clients[root].name} : ${dt(invoiceTotal(s.invoices[p.id]))}`, refs: [p.id, root] };
    },
  }),
  'invoice.update': def({
    roles: MC, desc: 'Modifier un brouillon de facture.', schema: z.object({ id: ref('invoice'), lines: z.array(z.object({ p: ref('product').optional(), label: text(200), q, price: money, tva: z.number() })).optional(), date: day.optional(), due: day.optional(), note: text().optional(), timbre: money.optional() }),
    run: (p, { s }) => { const i = need(s.invoices[p.id], 'Facture'); if (i.status === 'emise') fail('Une facture émise ne se modifie pas : fais un avoir'); Object.assign(i, clean({ ...p })); return { text: `Brouillon ${clientName(s, i.clientId)} modifié : ${dt(invoiceTotal(i))}`, refs: [i.id, i.clientId] }; },
  }),
  'invoice.delete': def({
    roles: MC, desc: 'Supprimer un brouillon de facture.', schema: z.object({ id: ref('invoice') }),
    run: (p, { s }) => { const i = need(s.invoices[p.id], 'Facture'); if (i.status === 'emise') fail('Une facture émise ne se supprime pas : fais un avoir'); for (const x of i.stopIds) delete s.stops[x]?.invoiceId; delete s.invoices[p.id]; return { text: `Brouillon ${clientName(s, i.clientId)} supprimé`, refs: [i.clientId] }; },
  }),
  'invoice.issue': def({
    roles: MC, sensitive: true, locked: true, desc: "Émettre une facture : elle reçoit son numéro et ne peut plus être modifiée.", schema: z.object({ id: ref('invoice') }),
    run: (p, c) => {
      const { s } = c, i = need(s.invoices[p.id], 'Facture'); if (i.status === 'emise') fail('Déjà émise');
      if (!i.lines.length) fail('Cette facture est vide');
      if (invoiceTotal(i) <= 0) fail('Le total de cette facture est nul ou négatif');
      const last = Object.values(s.invoices).filter((x) => x.status === 'emise' && x.type === 'facture').reduce((m, x) => (x.date > m ? x.date : m), '');
      const y = i.date.slice(0, 4);
      if (last > i.date) fail(`La dernière facture émise est du ${shortDay(last)} : la date ne peut pas être avant`);
      i.status = 'emise'; i.number = `${s.settings.prefix}-${y}-${String(nextNo(s, `F${y}`)).padStart(4, '0')}`;
      if (i.takeStock) for (const l of i.lines) if (l.p) add(s.stock, l.p, -l.q);
      return { text: `Facture ${i.number} émise pour ${clientName(s, i.clientId)} : ${dt(invoiceTotal(i))}`, refs: [i.id, i.clientId] };
    },
  }),
  'invoice.credit': def({
    roles: MC, sensitive: true, locked: true, desc: "Faire un avoir sur une facture émise, totale (sans lines) ou partielle. backToStock = la marchandise revient au dépôt.",
    schema: z.object({ id: auto, invoiceId: ref('invoice'), lines: z.array(z.object({ p: ref('product').optional(), label: text(200), q, price: money, tva: z.number() })).optional(), reason: text(200), backToStock: z.boolean() }),
    run: (p, c) => {
      const { s } = c, i = need(s.invoices[p.invoiceId], 'Facture'); if (i.status !== 'emise' || i.type !== 'facture') fail('Un avoir se fait sur une facture émise');
      const ls = p.lines?.length ? p.lines : i.lines, full = !p.lines?.length, y = c.day.slice(0, 4);
      const already = Object.values(s.invoices).filter((x) => x.refId === i.id).reduce((a, x) => a + invoiceTotal(x), 0);
      const cn: Invoice = { id: p.id, type: 'avoir', number: '', clientId: i.clientId, stopIds: [], lines: ls, date: c.day, due: c.day, status: 'emise', timbre: full ? i.timbre : 0, note: p.reason, refId: i.id };
      if (already + invoiceTotal(cn) > invoiceTotal(i) + 10) fail("L'avoir dépasse le montant de la facture");
      cn.number = `AV-${s.settings.prefix}-${y}-${String(nextNo(s, `A${y}`)).padStart(4, '0')}`;
      s.invoices[p.id] = cn;
      if (p.backToStock) for (const l of ls) if (l.p) add(s.stock, l.p, l.q);
      return { text: `Avoir ${cn.number} sur ${i.number} : ${dt(invoiceTotal(cn))}`, refs: [cn.id, i.id, i.clientId] };
    },
  }),
  'invoice.sent': def({
    roles: MC, hidden: true, locked: true, desc: 'Trace d’un envoi de facture par e-mail.', schema: z.object({ id: ref('invoice'), to: text(200) }),
    run: (p, c) => { const i = need(c.s.invoices[p.id], 'Facture'); (i.sent ??= []).push({ at: c.at, to: p.to }); return { text: `${i.number ?? 'Facture'} envoyée à ${p.to}`, refs: [i.id, i.clientId] }; },
  }),
  'payment.add': def({
    roles: MC, sensitive: true, desc: "Un client a payé : note l'argent reçu. Sans invoiceId, il règle les plus anciennes dettes d'abord. Un paiement peut couvrir plusieurs factures et inversement.",
    schema: z.object({ id: auto, clientId: ref('client'), amount: money.meta({ money: true }), method, date: day, invoiceId: ref('invoice').optional(), ref: text(60).optional().meta({ description: 'numéro de chèque ou de virement' }) }),
    run: (p, { s }) => { const cl = client(s, p.clientId); if (!p.amount) fail('Il faut un montant'); s.payments[p.id] = clean({ ...p }); return { text: `${dt(p.amount)} reçus de ${cl.name}`, refs: [p.id, cl.id, ...(p.invoiceId ? [p.invoiceId] : [])] }; },
  }),

  'task.save': def({
    roles: ALL, desc: "Créer ou modifier une tâche ou un rappel. kind recup = marchandise commandée au téléphone à aller chercher (supplier, lines) ; appel = appeler quelqu'un ; production = fabriquer q productId. who = id de la personne.",
    schema: z.object({ id: ref('task').optional().meta({ ref: 'task', auto: true }), title: text(200).optional(), kind: z.enum(['tache', 'appel', 'recup', 'production']).optional(), date: day.nullish(), time: time.nullish(), who: ref('user').optional(), clientId: ref('client').optional(), productId: ref('product').optional(), q: q.optional(), supplier: text(80).optional(), lines: z.array(mline).optional(), note: text().optional() }),
    run: (p, c) => {
      const { s } = c, tid = p.id ?? c.id, old = s.tasks[tid];
      if (p.kind === 'production' && (!p.productId || !p.q)) fail('Il faut un produit et une quantité');
      p.lines?.forEach((l) => material(s, l.m)); if (p.productId) product(s, p.productId);
      const title = p.title || old?.title || (p.kind === 'production' ? `Fabriquer ${qty(p.q!)} ${s.products[p.productId!].name}` : p.kind === 'recup' ? `Récupérer ${p.lines?.map((l) => `${qty(l.q)} ${s.materials[l.m].unit} de ${s.materials[l.m].name}`).join(', ') || 'la commande'}${p.supplier ? ` chez ${p.supplier}` : ''}` : '');
      if (!title) fail('Il faut un titre');
      const t = Object.assign({ kind: 'tache' }, old, clean({ ...p }), { title, id: tid }) as Task; if (p.date === null) delete t.date; if (p.time === null) delete t.time;
      s.tasks[tid] = t;
      return { text: `${old ? 'Tâche modifiée' : 'Noté'} : ${title}${t.date ? `, ${sayDay(t.date, c.day)}` : ''}`, refs: [tid, ...(p.clientId ? [p.clientId] : [])] };
    },
  }),
  'task.done': def({
    roles: ALL, desc: 'Cocher ou décocher une tâche. Pour une fabrication, préférer production.done ; pour une récupération, purchase.add avec taskId.', schema: z.object({ id: ref('task'), done: z.boolean() }),
    run: (p, c) => { const t = need(c.s.tasks[p.id], 'Tâche'); if (p.done) t.done = c.day; else delete t.done; return { text: `${p.done ? 'Fait' : 'À refaire'} : ${t.title}`, refs: [t.id] }; },
  }),
  'task.delete': def({
    roles: ALL, desc: 'Supprimer une tâche.', schema: z.object({ id: ref('task') }),
    run: (p, { s }) => { const t = need(s.tasks[p.id], 'Tâche'); delete s.tasks[p.id]; return `Tâche supprimée : ${t.title}`; },
  }),

  'memory.add': def({
    roles: ALL, desc: "Retenir un fait utile pour plus tard (préférence, promesse, habitude, contexte). Pas pour ce qui a déjà sa place : tâche, note client, commande.", schema: z.object({ id: auto, text: text(400).min(2), until: day.optional().meta({ description: "date après laquelle ce fait n'a plus d'intérêt" }) }),
    run: (p, c) => { c.s.memory[p.id] = clean({ id: p.id, text: p.text, at: c.day, by: c.by, until: p.until }); return `Retenu : ${p.text}`; },
  }),
  'memory.remove': def({
    roles: ALL, desc: 'Oublier un fait retenu.', schema: z.object({ id: z.string() }),
    run: (p, { s }) => { const m = need(s.memory[p.id], 'Souvenir'); delete s.memory[p.id]; return `Oublié : ${m.text}`; },
  }),
  'ask.add': def({
    roles: ALL, hidden: true, desc: 'Poser une question au manager.', schema: z.object({ id: auto, text: text(400).min(3), ref: z.string().optional(), options: z.array(z.object({ label: text(40), say: text(300) })).max(4).optional(), ai: z.boolean().optional(), day: day.optional() }),
    run: (p, c) => { c.s.asks[p.id] = clean({ ...p, from: c.by, at: c.at }); return `Question : ${p.text}`; },
  }),
  'ask.reply': def({
    roles: ALL, hidden: true, desc: 'Répondre à une question.', schema: z.object({ id: z.string(), reply: text(600) }),
    run: (p, { s }) => { const a = need(s.asks[p.id], 'Question'); a.reply = p.reply; return `Réponse envoyée : ${p.reply}`; },
  }),
  'question.answer': def({
    roles: M, hidden: true, desc: 'Répondre à une question du jour.', schema: z.object({ qid: z.string().max(200), choice: text(80), until: day.optional() }),
    run: (p, c) => { c.s.answers[p.qid] = clean({ at: c.at, choice: p.choice, until: p.until }); return `Réponse : ${p.choice}`; },
  }),
  'day.close': def({
    roles: M, hidden: true, desc: 'Boucler la journée.', schema: z.object({ date: day }),
    run: (p, c) => { c.s.days[p.date] = { at: c.at }; return 'Journée bouclée'; },
  }),
  'settings.save': def({
    roles: M, desc: "Régler l'espace : recipes active ou masque les recettes et coûts calculés (rien n'est perdu), objectif de vente par semaine (HT).",
    schema: z.object({ recipes: z.boolean().optional(), timbre: money.optional(), tva: z.number().min(0).max(100).optional(), prefix: text(8).optional(), weekGoal: money.optional(), voice: z.boolean().optional(), legal: z.object({ name: text(120), address: text(200), mf: text(40), phone: text(40), email: text(120), rib: text(60) }).partial().optional() }),
    run: (p, { s }) => { const { legal, ...r } = clean({ ...p }) as any; Object.assign(s.settings, r); if (legal) Object.assign(s.settings.legal, legal); return p.recipes === undefined ? 'Réglages enregistrés' : `Recettes ${p.recipes ? 'activées' : 'masquées, rien n’est effacé'}`; },
  }),
  'import.apply': def({
    roles: M, hidden: true, desc: 'Importer un tableau déjà mis en correspondance.', schema: z.object({ entity: z.enum(['products', 'clients', 'materials']), source: text(200), rows: z.array(z.record(z.string(), z.any())).min(1).max(5000) }),
    run: (p, c) => {
      const { s } = c, shape = { products: z.object({ ...productFields, stock: z.number().optional() }), clients: z.object({ ...clientFields, contact: text(80).optional(), parentName: text(120).optional() }), materials: z.object({ ...materialFields, stock: z.number().optional() }) }[p.entity];
      let created = 0, updated = 0;
      const byName = (o: Record<string, { name: string; sku?: string }>, n: string, sku?: string) => Object.entries(o).find(([, x]) => (sku && x.sku === sku) || slug(x.name) === slug(n))?.[0];
      p.rows.forEach((raw, i) => {
        const r = shape.safeParse(raw); if (!r.success) fail(`Ligne ${i + 1} : ${r.error.issues[0].path.join('.')} n'est pas valide`);
        const row = r.data as any;
        if (p.entity === 'products') {
          const id = byName(s.products, row.name, row.sku) ?? uniqueId(s.products, slug(row.name));
          if (saveProduct(s, id, row)) created++; else updated++;
          if (row.stock !== undefined) { if (row.stock) s.stock[id] = row.stock; else delete s.stock[id]; }
        } else if (p.entity === 'clients') {
          const { contact: ct, parentName, ...f } = row; let parent: string | undefined;
          if (parentName && slug(parentName) !== slug(row.name)) { parent = byName(s.clients, parentName); if (!parent) { parent = uniqueId(s.clients, slug(parentName)); saveClient(s, parent, { name: parentName, kind: 'enseigne' }, c); created++; } }
          const id = byName(s.clients, row.name) ?? uniqueId(s.clients, slug(row.name));
          if (ct) f.contacts = [{ name: ct, phone: row.phone }];
          if (saveClient(s, id, { ...f, ...(parent ? { parent, kind: 'magasin' } : {}) }, c)) created++; else updated++;
        } else {
          const id = byName(s.materials, row.name) ?? uniqueId(s.materials, slug(row.name)), old = s.materials[id];
          s.materials[id] = Object.assign({ unit: 'kg', low: 0, stock: 0 }, old, clean({ ...row }), { id }) as Material; if (old) updated++; else created++;
        }
      });
      return `Import ${p.source} : ${created} ajouté${created > 1 ? 's' : ''}, ${updated} mis à jour`;
    },
  }),
};
export type ActionType = keyof typeof defs | 'batch';

export const restOf = (x: Stop): Line[] => x.planned.flatMap((l) => { const d = x.result?.delivered.find((y) => y.p === l.p)?.q ?? 0; return d < l.q ? [{ p: l.p, q: l.q - d }] : []; });

const LOG_MAX = 5000;

/** Applique une action en modifiant l'état. Lève DomainError si elle est impossible. */
export function applyMut(s: State, a: Action): string {
  const c: Ctx = { s, id: a.id, at: a.at, by: a.by, day: dayOf(a.at) };
  let text = '', refs: Id[] = [], locked = false;
  const one = (type: string, payload: unknown, id: Id) => {
    const d = defs[type as keyof typeof defs]; if (!d) fail(`Action inconnue : ${type}`);
    const r = d.run(payload as never, { ...c, id });
    locked ||= !!d.locked;
    return typeof r === 'string' ? { text: r, refs: [] as Id[] } : { text: r.text, refs: r.refs ?? [] };
  };
  if (a.type === 'batch') {
    const parts = (a.payload.actions as { type: string; payload: unknown }[]).map((x, i) => ({ type: x.type, ...one(x.type, x.payload, `${a.id}.${i}`) }));
    const shown = parts.filter((x) => x.type !== 'question.answer');
    text = a.payload.label || (shown.length ? shown : parts).map((x) => x.text).join(' · '); refs = parts.flatMap((x) => x.refs);
  } else ({ text, refs } = one(a.type, a.payload, a.id));
  s.log.push(clean({ id: a.id, at: a.at, by: a.by, type: a.type, text, refs, via: a.via, locked: locked || undefined }));
  if (s.log.length > LOG_MAX) s.log.splice(0, s.log.length - LOG_MAX);
  return text;
}
export function apply(s: State, a: Action): { state: State; text: string } {
  const state = structuredClone(s);
  return { text: applyMut(state, a), state };
}

/** Contrôle la forme et les droits. À appeler avant toute écriture venue de l'extérieur. */
export function check(type: string, payload: unknown, role: Role): any {
  if (type === 'batch') {
    const b = z.object({ label: text(300).optional(), actions: z.array(z.object({ type: z.string(), payload: z.any() })).min(1).max(200) }).parse(payload);
    return { ...b, actions: b.actions.map((x) => ({ type: x.type, payload: check(x.type, x.payload, role) })) };
  }
  const d = defs[type as keyof typeof defs];
  if (!d) throw new DomainError(`Action inconnue : ${type}`);
  if (!d.roles.includes(role)) throw new DomainError("Ton rôle ne permet pas cette action");
  const r = d.schema.safeParse(payload);
  if (!r.success) { const i = r.error.issues[0]; throw new DomainError(`${i.path.join('.') || type} : ${i.message}`); }
  return r.data;
}
export const isSensitive = (type: string, payload: any): boolean =>
  type === 'batch' ? payload.actions.some((x: any) => isSensitive(x.type, x.payload)) : !!defs[type as keyof typeof defs]?.sensitive || (type === 'stop.done' && !!payload.paid?.amount);

export function emptyState(brand: State['brand'], settings: State['settings']): State {
  return { brand, settings: structuredClone(settings), products: {}, stock: {}, materials: {}, recipes: {}, batches: [], clients: {}, shelf: {}, stops: {}, vans: {}, routes: {}, purchases: {}, invoices: {}, payments: {}, handovers: [], tasks: {}, memory: {}, asks: {}, answers: {}, days: {}, counters: {}, log: [] };
}
