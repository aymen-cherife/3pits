import type { Action, BrandId, Client, Day, Id, Line, Product, State, User } from './types';
import { applyMut, emptyState } from './actions';
import { accounts, priceFor, rootOf, stopsOn, suggestRefill, unbilledStops } from './select';
import { addDays, ht, monthOf, slug, sum, weekday, ttc } from './util';

/** Espaces de départ. Le catalogue TheDate vient de thedate.tn (décembre 2026). Clients, quantités, coûts et contacts sont inventés. */

export const BRANDS: Record<BrandId, { name: string; settings: State['settings'] }> = {
  thedate: { name: 'TheDate', settings: { recipes: true, timbre: 1000, tva: 19, prefix: 'TD', voice: true, weekGoal: 6_500_000, legal: { name: 'TheDate (démo)', address: 'Adresse à compléter, Tunis', mf: '0000000/A/A/M/000', phone: '+216 00 000 000', email: 'contact@exemple.tn', rib: '' } } },
  tamz: { name: 'TAMZ', settings: { recipes: false, timbre: 1000, tva: 19, prefix: 'TZ', voice: true, weekGoal: 2_500_000, legal: { name: 'TAMZ (démo)', address: 'Adresse à compléter, Tunis', mf: '0000000/B/A/M/000', phone: '+216 00 000 000', email: 'contact@exemple.tn', rib: '' } } },
};
export const USERS: User[] = [
  { id: 'slim', name: 'Slim', role: 'manager', brands: ['thedate', 'tamz'] },
  { id: 'sami', name: 'Sami', role: 'livreur', brands: ['thedate'], plate: '000 TN 0000' },
  { id: 'walid', name: 'Walid', role: 'livreur', brands: ['tamz'], plate: '000 TN 0001' },
  { id: 'leila', name: 'Leïla', role: 'comptable', brands: ['thedate', 'tamz'] },
];

type P = Partial<Product> & { name: string; site?: number };
const D = 'Dattes à la pièce', C = 'Coffrets', PL = 'Plateaux', PT = 'Pots';
const choc = { noir: 'chocolat noir', lait: 'chocolat au lait', blanc: 'chocolat blanc' };
const td: P[] = [
  ...([['Goldy', 7500, `Praliné cacahuète, ${choc.lait}, éclats de noisettes`], ['Safra', 7500, `Praliné sésame, ${choc.lait}, graines de sésame`], ['Eclipse', 7500, `Praliné sésame, ${choc.noir}, graines de sésame`], ['Onyx', 7500, `Praliné cacahuète, ${choc.noir}, éclats de noisettes`], ['Perla', 8500, `Praliné amande et coco, ${choc.blanc}, noix de coco râpée`], ['Nocta', 8500, `Praliné noisette, fleur de sel, ${choc.noir}, grué de cacao`]] as const)
    .map(([n, site, ingredients]) => ({ name: `Pot ${n}`, cat: PT, site, ingredients, weight: '120 g', shelfDays: 120, low: 40, img: `/products/${slug(n)}.webp`, desc: 'Produit de démonstration : absent du site.' })),
  { name: 'Coffret Douceur', cat: C, site: 18500, sku: 'C-CD3', low: 20, weight: '3 dattes', shelfDays: 90 },
  { name: 'Mini Coffret Chocolat', cat: C, site: 17500, sku: 'MCC-3', low: 15, weight: '3 chocolats', shelfDays: 120 },
  { name: 'Coffret Signature', cat: C, site: 59500, sku: 'C-CS10', low: 12, weight: '10 dattes', shelfDays: 90 },
  { name: 'Coffret L’Excellence', cat: C, site: 114500, sku: 'C-CL20', low: 8, weight: '20 dattes', shelfDays: 90 },
  { name: 'Coffret Les Dix Essentiels', cat: C, site: 39500, sku: 'C-CLDE10', low: 12, weight: '10 dattes', shelfDays: 90 },
  { name: 'Coffret Les Vingt Essentiels', cat: C, site: 69500, sku: 'C-CLVE20', low: 8, weight: '20 dattes', shelfDays: 90 },
  { name: 'Coffret Signature Chocolat', cat: C, site: 55000, sku: 'CSC-12', low: 8, weight: '12 chocolats', shelfDays: 120 },
  { name: 'Coffret de 10 Dubai Edition', cat: C, site: 39500, low: 10, weight: '10 dattes', shelfDays: 60 },
  { name: 'Coffret de 20 Dubai Edition', cat: C, site: 69500, low: 6, weight: '20 dattes', shelfDays: 60 },
  { name: 'Coffret Octobre Rose', cat: C, site: 39500, sku: 'C-COR10', low: 0, weight: '10 dattes', shelfDays: 90 },
  { name: 'Plateau Nefta', cat: PL, site: 250000, sku: 'P-PN60', low: 0, weight: '60 dattes', shelfDays: 15 },
  { name: 'Plateau Tozeur', cat: PL, site: 315000, sku: 'P-PZ80', low: 0, weight: '80 dattes', shelfDays: 15 },
  { name: 'Plateau Le Djerid', cat: PL, site: 380000, sku: 'P-PLD100', low: 0, weight: '100 dattes', shelfDays: 15 },
  ...([['Goldy', 'Praliné cacahuète, chocolat au lait, éclats de noisettes'], ['Safra', 'Praliné sésame, chocolat au lait, graines de sésame'], ['Eclipse', 'Praliné sésame, chocolat noir, graines de sésame'], ['Onyx', 'Praliné cacahuète, chocolat noir, éclats de noisettes'], ['Roséa', 'Confit framboise vanille, chocolat au lait'], ['Amber', 'Confit d’orange épicée, chocolat noir'], ['Latte', 'Café et amande, chocolat blanc'], ['Eden', 'Confit framboise vanille, chocolat blanc'], ['Nocta', 'Praliné noisette, fleur de sel, grué de cacao, chocolat noir'], ['Ivoire', 'Praliné pistache, chocolat blanc'], ['Éclat', 'Praliné noisette, grué de cacao, chocolat au lait'], ['Perla', 'Praliné amande et coco, chocolat blanc'], ['Persée', 'Praliné pistache, chocolat au lait'], ['Rubis', 'Confit framboise vanille, chocolat noir']] as const)
    .map(([name, ingredients]) => ({ name, cat: D, site: 3500, ingredients: 'Datte, ' + ingredients.toLowerCase(), low: 0, shelfDays: 90 })),
];
const tz: P[] = [
  { name: 'Sirop de dattes 350 g', cat: 'Sirops', site: 9500, low: 30, weight: '350 g', shelfDays: 540 },
  { name: 'Sirop de dattes 700 g', cat: 'Sirops', site: 16500, low: 20, weight: '700 g', shelfDays: 540 },
  { name: 'Pâte de dattes 500 g', cat: 'Pâtes', site: 7800, low: 40, weight: '500 g', shelfDays: 365 },
  { name: 'Sucre de dattes 250 g', cat: 'Sucres', site: 8900, low: 25, weight: '250 g', shelfDays: 540 },
  { name: 'Barre datte amande', cat: 'Barres', site: 2400, low: 100, weight: '40 g', shelfDays: 180 },
  { name: 'Barre datte cacao', cat: 'Barres', site: 2400, low: 100, weight: '40 g', shelfDays: 180 },
  { name: 'Vinaigre de dattes 25 cl', cat: 'Sirops', site: 11000, low: 12, weight: '25 cl', shelfDays: 720 },
];
type M = { name: string; unit?: string; low: number; price: number; supplier: string; stock: number };
const mats: Record<BrandId, M[]> = {
  thedate: [
    { name: 'Dattes Deglet Nour', low: 80, price: 9500, supplier: 'Coopérative Tozeur', stock: 260 }, { name: 'Chocolat noir', low: 25, price: 62000, supplier: 'Grossiste chocolat', stock: 70 },
    { name: 'Chocolat au lait', low: 25, price: 58000, supplier: 'Grossiste chocolat', stock: 75 }, { name: 'Chocolat blanc', low: 15, price: 60000, supplier: 'Grossiste chocolat', stock: 45 },
    { name: 'Sucre', low: 15, price: 1650, supplier: 'Ben Yaghlane', stock: 60 }, { name: 'Pistache', low: 5, price: 95000, supplier: 'Ben Yaghlane', stock: 18 },
    { name: 'Noisette', low: 8, price: 52000, supplier: 'Ben Yaghlane', stock: 26 }, { name: 'Cacahuète', low: 8, price: 9000, supplier: 'Ben Yaghlane', stock: 30 },
    { name: 'Sésame', low: 6, price: 12000, supplier: 'Ben Yaghlane', stock: 22 }, { name: 'Amande', low: 8, price: 38000, supplier: 'Ben Yaghlane', stock: 24 },
  ],
  tamz: [{ name: 'Dattes Allig', low: 100, price: 5200, supplier: 'Coopérative Kébili', stock: 420 }, { name: 'Amande', low: 6, price: 38000, supplier: 'Ben Yaghlane', stock: 20 }, { name: 'Cacao', low: 4, price: 45000, supplier: 'Grossiste chocolat', stock: 12 }],
};
type Cl = Partial<Client> & { name: string; wd?: number };
const st = (parent: string, area: string, lat: number, lng: number, wd: number, every = 7): Cl => ({ name: `${parent} ${area}`, parent, kind: 'magasin', mode: 'commande', area: area.replace('Market ', ''), lat, lng, wd, every });
const ep = (name: string, area: string, lat: number, lng: number, wd: number, every: number, mode: 'depot' | 'direct' = 'depot', driverNote?: string): Cl => ({ name, area, kind: 'epicerie', mode, lat, lng, wd, every, driverNote });
const cls: Record<BrandId, Cl[]> = {
  thedate: [
    { name: 'Monoprix', kind: 'enseigne', terms: 45, contacts: [{ name: 'Mme Hela', role: 'Achats', phone: '00 000 101' }], note: 'Prix négocié une fois pour tous les magasins.' },
    st('Monoprix', 'Lac 2', 36.846, 10.277, 0), st('Monoprix', 'Menzah 6', 36.848, 10.169, 1), st('Monoprix', 'La Marsa', 36.878, 10.324, 3), st('Monoprix', 'Centre-ville', 36.8, 10.18, 4),
    { name: 'Carrefour', kind: 'enseigne', terms: 60, contacts: [{ name: 'M. Anis', role: 'Chef de rayon', phone: '00 000 102' }] },
    { ...st('Carrefour', 'La Marsa', 36.889, 10.305, 1), driverNote: 'Quai de réception derrière, avant 10 h' }, st('Carrefour', 'Market Ennasr', 36.86, 10.16, 3),
    { name: 'MG', kind: 'enseigne', terms: 30, contacts: [{ name: 'M. Karim', role: 'Achats', phone: '00 000 103' }] },
    st('MG', 'Lac 1', 36.832, 10.236, 2), st('MG', 'Menzah 5', 36.843, 10.176, 4), st('MG', 'Ariana', 36.862, 10.194, 0), st('MG', 'Aouina', 36.856, 10.259, 3),
    ep('Épicerie de la Mosquée', 'Lac 2', 36.848, 10.274, 2, 14, 'depot', 'La boutique juste devant la mosquée'), ep('Épicerie Ben Salah', 'La Marsa', 36.88, 10.327, 3, 14), ep('Superette El Yosr', 'Ariana', 36.866, 10.19, 0, 14),
    ep('Superette Mongi', 'Bardo', 36.81, 10.134, 1, 21), ep('Alimentation Zitouna', 'Médina', 36.798, 10.171, 4, 14, 'depot', 'Se garer place du Gouvernement, finir à pied'), ep('Superette du Lac', 'Lac 1', 36.834, 10.24, 2, 14),
    ep('Épicerie Fine Carthage', 'Carthage', 36.856, 10.33, 3, 14), ep('Pharmacie Ennasr', 'Ennasr', 36.861, 10.157, 3, 21), ep('Parapharmacie du Lac', 'Lac 2', 36.845, 10.279, 0, 21), ep('Superette Amira', 'Aouina', 36.853, 10.256, 4, 21, 'direct'), ep('Épicerie Habib', 'El Menzah 9', 36.853, 10.155, 1, 21, 'direct'), ep('Superette Nour', 'Soukra', 36.875, 10.247, 2, 14),
    { name: 'Hôtel Les Jasmins', kind: 'pro', mode: 'commande', area: 'Gammarth', lat: 36.917, lng: 10.287, terms: 30, wd: 4, every: 14, contacts: [{ name: 'Mme Salma', role: 'Économat', phone: '00 000 104' }] },
    { name: 'Cabinet Atlas Conseil', kind: 'pro', mode: 'commande', area: 'Lac 1', lat: 36.835, lng: 10.238, terms: 30, contacts: [{ name: 'M. Yassine', role: 'Office manager', phone: '00 000 105' }], note: 'Coffrets de fin d’année pour leurs clients, une fois par an.' },
  ],
  tamz: [
    { name: 'Monoprix', kind: 'enseigne', terms: 45, contacts: [{ name: 'M. Nader', role: 'Achats', phone: '00 000 201' }] }, st('Monoprix', 'Lac 2', 36.846, 10.277, 1), st('Monoprix', 'La Marsa', 36.878, 10.324, 3),
    { name: 'Aziza', kind: 'enseigne', terms: 60, contacts: [] }, st('Aziza', 'Bardo', 36.81, 10.136, 0), st('Aziza', 'Ariana', 36.864, 10.19, 2), st('Aziza', 'Mourouj', 36.735, 10.206, 4),
    ep('Bio Shop Marsa', 'La Marsa', 36.879, 10.322, 3, 14), ep('Salle Fit Lac', 'Lac 1', 36.833, 10.235, 2, 14, 'direct'), ep('Herboristerie El Baraka', 'Médina', 36.799, 10.172, 4, 21), ep('Épicerie Verte', 'Menzah 7', 36.857, 10.165, 1, 14),
  ],
};

function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function seed(brand: BrandId, now: Day, mode: 'demo' | 'vide' = 'demo'): Action[] {
  const r = rng(brand === 'thedate' ? 7 : 11), s = emptyState(brand, BRANDS[brand].settings), out: Action[] = [];
  const boss = 'slim', driver = brand === 'thedate' ? 'sami' : 'walid';
  let n = 0; const nid = (p: string) => `${p}${++n}`;
  // Les pièces des derniers jours manquent encore, comme dans la vraie vie.
  const paper = (d: Day) => (d < addDays(now, -10) ? 'exemple' : undefined);
  const act = (d: Day, h: string, type: string, payload: any, by: Id = boss) => {
    const a: Action = { id: `seed-${brand}-${out.length}`, type, payload, at: new Date(`${d}T${h}:00+01:00`).toISOString(), by };
    applyMut(s, a); out.push(a);
  };
  const DAYS = 75, d0 = addDays(now, -DAYS - 1);
  const start = mode === 'demo' ? d0 : now;

  act(start, '07:00', 'import.apply', { entity: 'materials', source: 'de départ', rows: mats[brand].map((m) => ({ ...m, unit: 'kg', stock: mode === 'demo' ? m.stock : 0 })) });
  act(start, '07:01', 'import.apply', { entity: 'products', source: brand === 'thedate' ? 'thedate.tn' : 'de départ', rows: (brand === 'thedate' ? td : tz).map(({ site, ...p }) => ({ ...p, price: ht(site!, 19), tva: 19, cost: Math.round(site! * (p.cat === PT ? 0.42 : 0.38)), ...(brand === 'thedate' && !p.img ? { img: `/products/${slug(p.name.replace('’', ''))}.webp` } : {}) })) });
  if (brand === 'thedate') {
    const rec = (p: string, y: number, items: Record<string, number>) => s.products[p] && act(start, '07:02', 'recipe.save', { productId: p, yield: y, items: Object.entries(items).map(([m, q]) => ({ m, q })) });
    const nut: Record<string, [string, string]> = { goldy: ['chocolat-au-lait', 'cacahuete'], safra: ['chocolat-au-lait', 'sesame'], eclipse: ['chocolat-noir', 'sesame'], onyx: ['chocolat-noir', 'cacahuete'], perla: ['chocolat-blanc', 'amande'], nocta: ['chocolat-noir', 'noisette'] };
    for (const [k, [c, x]] of Object.entries(nut)) rec(`pot-${k}`, 50, { 'dattes-deglet-nour': 3, [c]: 1.5, [x]: 0.8, sucre: 0.4 });
    const box = (p: string, k: number) => rec(p, 10, { 'dattes-deglet-nour': 0.12 * k, 'chocolat-noir': 0.05 * k, 'chocolat-au-lait': 0.05 * k, 'chocolat-blanc': 0.02 * k, pistache: 0.012 * k, noisette: 0.012 * k, sucre: 0.02 * k });
    box('coffret-douceur', 3); box('coffret-signature', 10); box('coffret-lexcellence', 20); box('coffret-les-dix-essentiels', 10); box('coffret-les-vingt-essentiels', 20);
  }
  if (mode === 'vide') return out;

  for (const c of cls[brand]) {
    const { wd: _, parent, ...f } = c;
    act(start, '07:10', 'import.apply', { entity: 'clients', source: 'liste clients', rows: [{ ...f, ...(parent ? { parentName: parent } : {}), terms: c.terms ?? (parent ? s.clients[slug(parent)].terms : 0) }] });
  }
  const disc: Record<string, number> = brand === 'thedate' ? { monoprix: 0.8, carrefour: 0.76, mg: 0.82 } : { monoprix: 0.82, aziza: 0.74 };
  const isPot = (p: Product) => (brand === 'thedate' ? p.cat === PT : p.cat !== 'Barres');
  for (const [c, k] of Object.entries(disc)) act(start, '07:20', 'batch', { label: `Prix négociés ${s.clients[c].name}`, actions: Object.values(s.products).filter((p) => p.cat !== D && p.cat !== PL).map((p) => ({ type: 'client.price', payload: { clientId: c, productId: p.id, price: Math.round((p.price * k) / 10) * 10 } })) });

  const pots = Object.values(s.products).filter(isPot).map((p) => p.id);
  const boxes = Object.values(s.products).filter((p) => (brand === 'thedate' ? ['coffret-douceur', 'mini-coffret-chocolat', 'coffret-les-dix-essentiels', 'coffret-signature'].includes(p.id) : p.cat === 'Barres')).map((p) => p.id);
  const target = (p: Id) => (pots.includes(p) ? 230 : boxes.includes(p) ? (brand === 'thedate' ? 60 : 320) : 10);
  for (const p of Object.values(s.products)) if (pots.includes(p.id) || boxes.includes(p.id) || p.cat === C) act(start, '07:30', 'stock.move', { productId: p.id, mode: 'set', q: target(p.id), reason: 'recomptage' });

  const clients = cls[brand].map((c) => ({ ...c, id: slug(c.name) })).filter((c) => c.wd !== undefined);
  const jitter = (x: number, p = 0.35) => Math.max(1, Math.round(x * (1 - p + 2 * p * r())));
  const order = (c: (typeof clients)[number]): Line[] => {
    const big = c.kind === 'magasin', set = pots.filter(() => r() < (big ? 0.7 : 0.45)).slice(0, big ? 5 : 3);
    const ls = (set.length ? set : pots.slice(0, 1)).map((p) => ({ p, q: big ? jitter(3) * 6 : jitter(6) }));
    if (big && r() < 0.75) ls.push({ p: boxes[Math.floor(r() * boxes.length)], q: jitter(brand === 'thedate' ? 5 : 24) });
    if (c.kind === 'pro') ls.push({ p: boxes[boxes.length - 1], q: jitter(8) });
    return ls;
  };
  const dueOn = (c: (typeof clients)[number], d: Day) => { const e = c.every!; if (weekday(d) !== c.wd) return false; const w = Math.round((new Date(d + 'T12:00Z').getTime() / 864e5 - c.wd!) / 7); return w % Math.max(1, Math.round(e / 7)) === clients.indexOf(c) % Math.max(1, Math.round(e / 7)); };
  const times = ['08:50', '09:25', '10:05', '10:50', '11:30', '12:15', '14:10', '15:00', '15:45', '16:30', '17:00', '17:20'];
  const skipQuiet = brand === 'thedate' ? 'superette-mongi' : 'herboristerie-el-baraka';

  const plan = (d: Day) => {
    for (const c of clients) if (dueOn(c, d) && !(c.id === skipQuiet && d > addDays(now, -40))) {
      const id = nid('p'), depot = c.mode !== 'commande';
      act(addDays(d, -1), '16:00', 'stop.plan', { id, clientId: c.id, date: d, driverId: driver, lines: depot ? [] : order(c), ...(c.id === 'carrefour-la-marsa' ? { promise: '10:00' } : c.id === 'monoprix-lac-2' ? { promise: '11:00' } : {}) });
    }
  };
  const produce = (d: Day, floor = 0.45) => {
    for (const p of [...pots, ...boxes]) if ((s.stock[p] ?? 0) < target(p) * floor) act(d, '15:30', 'production.done', { id: nid('b'), productId: p, q: Math.round((target(p) - (s.stock[p] ?? 0)) / 10) * 10, date: d });
    for (const m of Object.values(s.materials)) if (m.stock < m.low * 1.3) { const q = Math.round(m.low * 3); act(d, '11:00', 'purchase.add', { id: nid('a'), supplier: m.supplier!, kind: 'matiere', lines: [{ m: m.id, q }], total: Math.round(m.price! * q * 1.19), tva: Math.round(m.price! * q * 0.19), date: d, paid: true, file: paper(d) }); }
  };

  for (let i = DAYS; i >= 1; i--) {
    const d = addDays(now, -i), last = i === 1;
    if (weekday(d) === 6 && !last) continue;
    plan(d);
    if (last && !stopsOn(s, d).length) for (const c of clients.slice(2, 6)) act(addDays(d, -1), '16:00', 'stop.plan', { id: nid('p'), clientId: c.id, date: d, driverId: driver, lines: c.mode === 'commande' ? order(c) : [] });
    if (last && !stopsOn(s, d).some((x) => s.clients[x.clientId].mode === 'depot')) act(addDays(d, -1), '16:10', 'stop.plan', { id: nid('p'), clientId: brand === 'thedate' ? 'epicerie-de-la-mosquee' : 'bio-shop-marsa', date: d, driverId: driver, lines: [] });
    const road = stopsOn(s, d, driver);
    if (road.length) {
      const load = new Map<Id, number>();
      const plans = road.map((x) => ({ x, ls: x.planned.length ? x.planned : s.shelf[x.clientId] ? suggestRefill(s, x.clientId) : order(clients.find((c) => c.id === x.clientId)!) }));
      for (const { ls } of plans) for (const l of ls) load.set(l.p, (load.get(l.p) ?? 0) + l.q);
      act(d, '08:10', 'van.load', { driverId: driver, date: d, lines: [...load].map(([p, q]) => ({ p, q: q + (pots.includes(p) ? 4 : 0) })) }, driver);
      const forgotten = last ? road.find((x) => s.clients[x.clientId].mode === 'depot') : undefined;
      let partial = last;
      plans.forEach(({ x, ls }, k) => {
        if (x === forgotten || s.stops[x.id].status !== 'prevu') return;
        const c = s.clients[x.clientId], h = times[Math.min(k, 11)];
        let delivered = ls;
        if (partial && x.planned.length && units0(x.planned) > 20) { delivered = ls.map((l, j) => (j === 0 ? { ...l, q: Math.max(1, l.q - 10) } : l)); partial = false; }
        const sh = s.shelf[c.id];
        const counted = c.mode === 'depot' && sh ? Object.entries(sh).map(([p, q]) => ({ p, q: Math.floor(q * r() * 0.45) })) : undefined;
        if (counted) delivered = counted.map((l) => ({ p: l.p, q: Math.max(0, (sh[l.p] ?? 0) - l.q) })).filter((l) => l.q > 0);
        let value = 0;
        if (counted) value = sum(counted, (l) => ((sh[l.p] ?? 0) - l.q) * ttc(priceFor(s, c.id, l.p), 19));
        if (c.mode === 'direct') value = sum(delivered, (l) => l.q * ttc(priceFor(s, c.id, l.p), 19));
        const paid = value > 0 && c.kind === 'epicerie' ? (r() < 0.75 ? value : Math.round((value * 0.5) / 5000) * 5000) : 0;
        act(d, h, 'stop.done', { id: x.id, delivered, ...(counted ? { counted } : {}), ...(paid ? { paid: { amount: paid, method: 'especes' } } : {}) }, driver);
      });
      const left = Object.entries(s.vans[driver].stock).filter(([, q]) => q > 0).map(([p, q]) => ({ p, q }));
      const held = sum(Object.values(s.payments).filter((p) => p.driverId === driver && p.method === 'especes'), (p) => p.amount) - sum(s.handovers, (h) => h.amount);
      act(d, '17:40', 'van.back', { driverId: driver, date: d, counted: last && left[0] ? left.map((l, j) => (j ? l : { ...l, q: Math.max(0, l.q - 2) })) : left, cash: last ? Math.max(0, held - (held > 60000 ? 20000 : 0)) : held }, driver);
    }
    if (!last || true) produce(d, last ? 0.55 : 0.45);
    if (i % 6 === 0) act(d, '12:30', 'purchase.add', { id: nid('a'), supplier: 'Station-service', kind: 'frais', label: 'Gasoil', lines: [], total: 90000, date: d, paid: true, file: paper(d) });
    if (d.slice(8) === '05') act(d, '09:00', 'purchase.add', { id: nid('a'), supplier: '', kind: 'frais', label: 'Loyer atelier', lines: [], total: brand === 'thedate' ? 1_800_000 : 900_000, date: d, paid: true, file: paper(d) });
    // Fin de mois : une facture par enseigne.
    if (monthOf(addDays(d, 1)) !== monthOf(d) || (weekday(d) === 5 && monthOf(addDays(d, 2)) !== monthOf(d))) {
      const by = new Map<Id, Id[]>();
      for (const x of unbilledStops(s)) { const rt = rootOf(s, x.clientId); if (s.clients[rt].kind !== 'epicerie') by.set(rt, [...(by.get(rt) ?? []), x.id]); }
      for (const [c, ids] of by) { const id = nid('f'); act(d, '18:00', 'invoice.create', { id, clientId: c, stopIds: ids }); act(d, '18:05', 'invoice.issue', { id }); }
    }
    // Les enseignes règlent avec du retard ; MG et Aziza traînent.
    if (weekday(d) === 2) {
      const acc = accounts(s);
      for (const [c, a] of Object.entries(acc)) for (const it of a.items) if (it.kind === 'facture' && it.left > 0 && it.due < d && c !== 'mg' && c !== 'aziza' && s.clients[c].kind !== 'epicerie') act(d, '10:30', 'payment.add', { id: nid('e'), clientId: c, amount: it.left, method: 'virement', date: d, invoiceId: it.id, ref: `VIR ${1000 + n}` });
      const mg = acc[brand === 'thedate' ? 'mg' : 'aziza']?.items.find((x) => x.kind === 'facture' && x.left > 0);
      if (mg && i < 16 && i > 8) act(d, '10:40', 'payment.add', { id: nid('e'), clientId: brand === 'thedate' ? 'mg' : 'aziza', amount: Math.round((mg.left * 0.3) / 10000) * 10000, method: 'cheque', date: d, invoiceId: mg.id, ref: `CHQ ${1000 + n}` });
    }
    if (i <= 9 && !last) act(d, '18:30', 'day.close', { date: d });
  }

  // Aujourd'hui et la suite : rien n'est encore fait, la journée est à jouer.
  const y = addDays(now, -1);
  for (let i = 0; i <= 9; i++) { const d = addDays(now, i); if (i && weekday(d) === 6) continue; const k = out.length; plan(d); for (const a of out.slice(k)) if (a.at > y + 'T17:00') a.at = new Date(`${y}T16:30:00+01:00`).toISOString(); }
  const todays = stopsOn(s, now, driver);
  if (brand === 'thedate') {
    for (const c of ['superette-du-lac', 'epicerie-ben-salah', 'monoprix-la-marsa', 'epicerie-fine-carthage']) if (todays.length < 5 && !todays.some((x) => x.clientId === c)) { act(y, '16:40', 'stop.plan', { id: nid('p'), clientId: c, date: now, driverId: driver, lines: c.startsWith('mono') ? order(clients.find((x) => x.id === c)!) : [] }); todays.push(s.stops[`p${n}`]); }
    const big = [5, 6, 7].map((k) => addDays(now, k)).find((d) => weekday(d) < 5)!;
    act(y, '11:20', 'stop.plan', { id: nid('p'), clientId: 'cabinet-atlas-conseil', date: big, driverId: driver, lines: [{ p: 'coffret-douceur', q: 250 }], special: true, promise: '12:00', note: 'Cartes de vœux fournies par le client, à glisser dedans' });
    act(addDays(now, -3), '10:15', 'task.save', { kind: 'recup', supplier: 'Grossiste chocolat', lines: [{ m: 'chocolat-noir', q: 100 }], date: y });
    act(y, '15:00', 'task.save', { title: 'Appeler Mme Hela pour la tête de gondole de janvier', kind: 'appel', clientId: 'monoprix', date: now, time: '11:00', who: boss });
    act(y, '15:05', 'task.save', { title: 'Envoyer les photos du Coffret Dubai à Carrefour', kind: 'tache', clientId: 'carrefour', date: now, who: boss });
    act(y, '15:06', 'task.save', { kind: 'production', productId: 'pot-nocta', q: 60, date: now, who: boss });
    act(addDays(now, -5), '15:10', 'memory.add', { id: nid('m'), text: 'Carrefour veut essayer le Pot Perla dans deux magasins en janvier.' });
    act(addDays(now, -2), '09:10', 'memory.add', { id: nid('m'), text: 'M. Karim (MG) a promis un virement avant la fin du mois.' });
    act(y, '17:55', 'ask.add', { id: nid('q'), text: 'Il me manque la facture du dernier achat chez Ben Yaghlane. Tu peux me l’envoyer ?' }, 'leila');
  } else {
    if (!todays.length) act(y, '16:40', 'stop.plan', { id: nid('p'), clientId: 'bio-shop-marsa', date: now, driverId: driver, lines: [] });
    act(y, '15:00', 'task.save', { title: 'Demander à Aziza la date du virement', kind: 'appel', clientId: 'aziza', date: now, who: boss });
  }
  return out;
}
const units0 = (ls: Line[]) => ls.reduce((a, l) => a + l.q, 0);

