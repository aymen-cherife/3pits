import { describe, expect, it } from 'vitest';
import { apply, applyMut, check, emptyState } from '../src/domain/actions';
import { BRANDS, seed, USERS } from '../src/domain/seed';
import { accounts, aging, costOf, expectedOrders, linesTTC, settles, shortages, stopsOn, supply, timeline, totals, toTime } from '../src/domain/select';
import { project } from '../src/domain/project';
import { answerAction, questions } from '../src/domain/questions';
import { addDays, today } from '../src/domain/util';
import type { Action, State } from '../src/domain/types';

const D = '2026-12-24';
let k = 0;
const ev = (type: string, payload: any, by = 'slim', at = `${D}T09:00:00Z`): Action => ({ id: `e${++k}`, type, payload: check(type, payload, by === 'sami' ? 'livreur' : 'manager'), at, by });
const run = (s: State, ...xs: [string, any, string?][]) => { for (const [t, p, by] of xs) applyMut(s, ev(t, p, by)); return s; };
/** Pot à 5,500 TTC, 200 en stock ; MG avec deux magasins ; une épicerie en dépôt. */
const base = () => run(emptyState('thedate', BRANDS.thedate.settings),
  ['product.save', { id: 'pot', name: 'Pot', price: 4622 }], ['stock.move', { productId: 'pot', mode: 'set', q: 200, reason: 'recomptage' }],
  ['client.save', { id: 'mg', name: 'MG', kind: 'enseigne', terms: 30 }], ['client.save', { id: 'lac', name: 'MG Lac', parent: 'mg' }], ['client.save', { id: 'menzah', name: 'MG Menzah', parent: 'mg' }],
  ['client.save', { id: 'epi', name: 'Épicerie', kind: 'epicerie', mode: 'depot' }]);

describe('livraisons', () => {
  it('commandé 100, chargé 95, accepté 90 : le reste est posé, les 5 rentrent au retour', () => {
    const s = run(base(), ['stop.plan', { id: 'a', clientId: 'lac', date: D, driverId: 'sami', lines: [{ p: 'pot', q: 100 }] }], ['van.load', { driverId: 'sami', date: D, lines: [{ p: 'pot', q: 95 }] }, 'sami'], ['stop.done', { id: 'a', delivered: [{ p: 'pot', q: 90 }] }, 'sami']);
    expect(s.stock.pot).toBe(105); expect(s.vans.sami.stock.pot).toBe(5); expect(s.stops.a.rest).toBe('ouvert');
    run(s, ['van.back', { driverId: 'sami', date: D, counted: [{ p: 'pot', q: 5 }] }, 'sami']);
    expect(s.stock.pot).toBe(110); expect(s.routes[`${D}|sami`].back!.gap).toEqual([]);
    run(s, ['stop.rest', { id: 'a', date: addDays(D, 1), newId: 'b' }]);
    expect(s.stops.b.planned).toEqual([{ p: 'pot', q: 10 }]);
    expect(linesTTC(s.stops.a.result!.sold)).toBe(90 * 5500);
  });
  it('dépôt : 12 laissés, 4 restants, 2 repris abîmés : 8 vendus, 44 DT', () => {
    const s = run(base(), ['stop.plan', { id: 'a', clientId: 'epi', date: D, driverId: 'sami', lines: [] }], ['stop.done', { id: 'a', delivered: [{ p: 'pot', q: 12 }] }, 'sami'], ['stop.plan', { id: 'b', clientId: 'epi', date: D, driverId: 'sami', lines: [] }]);
    expect(accounts(s).epi).toBeUndefined();
    run(s, ['stop.done', { id: 'b', counted: [{ p: 'pot', q: 4 }], returned: [{ p: 'pot', q: 2, bad: true }], delivered: [{ p: 'pot', q: 10 }], paid: { amount: 30000, method: 'especes' } }, 'sami']);
    expect(linesTTC(s.stops.b.result!.sold)).toBe(44000); expect(s.shelf.epi.pot).toBe(12); expect(accounts(s).epi.balance).toBe(14000);
    expect(s.vans.sami.stock.pot).toBeUndefined();
  });
  it('livrer plus que chargé sort du dépôt sans bloquer', () => {
    const s = run(base(), ['van.load', { driverId: 'sami', date: D, lines: [{ p: 'pot', q: 5 }] }], ['stop.plan', { id: 'a', clientId: 'lac', date: D, driverId: 'sami', lines: [{ p: 'pot', q: 5 }] }], ['stop.done', { id: 'a', delivered: [{ p: 'pot', q: 8 }] }, 'sami']);
    expect(s.stock.pot).toBe(192); expect(s.vans.sami.stock.pot).toBeUndefined();
  });
  it('faire un arrêt avant un autre laisse une remarque, et valider deux fois est refusé', () => {
    const s = run(base(), ['stop.plan', { id: 'a', clientId: 'lac', date: D, driverId: 'sami', lines: [] }], ['stop.plan', { id: 'b', clientId: 'epi', date: D, driverId: 'sami', lines: [] }], ['stop.done', { id: 'b', delivered: [] }, 'sami']);
    expect(s.stops.b.result!.ahead).toEqual(['MG Lac']);
    expect(() => applyMut(s, ev('stop.done', { id: 'b', delivered: [] }, 'sami'))).toThrow('déjà validé');
  });
  it('un écart au retour attend une décision', () => {
    const s = run(base(), ['van.load', { driverId: 'sami', date: D, lines: [{ p: 'pot', q: 10 }] }], ['van.back', { driverId: 'sami', date: D, counted: [{ p: 'pot', q: 8 }] }, 'sami']);
    expect(s.stock.pot).toBe(198); run(s, ['route.solve', { driverId: 'sami', date: D, lost: false }]); expect(s.stock.pot).toBe(200);
  });
});

describe('prix et argent', () => {
  it("le prix de l'enseigne vaut pour ses magasins, l'exception gagne, l'ancien prix reste sur le passé", () => {
    const s = run(base(), ['client.price', { clientId: 'mg', productId: 'pot', price: 4000 }], ['client.price', { clientId: 'menzah', productId: 'pot', price: 3900 }], ['stop.plan', { id: 'a', clientId: 'lac', date: D, driverId: 'sami', lines: [{ p: 'pot', q: 10 }] }], ['stop.done', { id: 'a', delivered: [{ p: 'pot', q: 10 }] }], ['client.price', { clientId: 'mg', productId: 'pot', price: 1000 }], ['stop.plan', { id: 'b', clientId: 'menzah', date: D, driverId: 'sami', lines: [{ p: 'pot', q: 1 }] }], ['stop.done', { id: 'b', delivered: [{ p: 'pot', q: 1 }] }]);
    expect(s.stops.a.result!.sold[0].price).toBe(4000); expect(s.stops.b.result!.sold[0].price).toBe(3900);
  });
  it('facture : numéro, timbre, paiements partiels, avoir', () => {
    const s = run(base(), ['stop.plan', { id: 'a', clientId: 'lac', date: D, driverId: 'sami', lines: [{ p: 'pot', q: 100 }] }], ['stop.done', { id: 'a', delivered: [{ p: 'pot', q: 100 }] }], ['invoice.create', { id: 'f', clientId: 'lac', stopIds: ['a'] }], ['invoice.issue', { id: 'f' }]);
    const t = totals(s.invoices.f.lines, s.invoices.f.timbre);
    expect(t).toMatchObject({ net: 462200, tax: 87818, total: 551018 }); expect(s.invoices.f.number).toBe('TD-2026-0001'); expect(s.invoices.f.clientId).toBe('mg');
    expect(accounts(s).mg.balance).toBe(551018);
    run(s, ['payment.add', { clientId: 'mg', id: 'p1', amount: 300000, method: 'cheque', date: D }], ['payment.add', { id: 'p2', clientId: 'lac', amount: 251018, method: 'virement', date: D }]);
    expect(accounts(s).mg.balance).toBe(0);
    expect(() => applyMut(s, ev('invoice.update', { id: 'f', note: 'x' }))).toThrow('émise');
    run(s, ['invoice.credit', { id: 'c', invoiceId: 'f', reason: 'retour', backToStock: true }]);
    expect(accounts(s).mg.balance).toBe(-551018); expect(s.stock.pot).toBe(200);
    expect(() => applyMut(s, ev('invoice.credit', { id: 'c2', invoiceId: 'f', reason: 'x', backToStock: false }))).toThrow('dépasse');
  });
  it('une livraison ne se facture pas deux fois', () => {
    const s = run(base(), ['stop.plan', { id: 'a', clientId: 'lac', date: D, driverId: 'sami', lines: [{ p: 'pot', q: 1 }] }], ['stop.done', { id: 'a', delivered: [{ p: 'pot', q: 1 }] }], ['invoice.create', { id: 'f', clientId: 'mg', stopIds: ['a'] }]);
    expect(() => applyMut(s, ev('invoice.create', { id: 'g', clientId: 'mg', stopIds: ['a'] }))).toThrow('déjà');
  });
});

describe('recettes', () => {
  it('masquer les recettes ne perd rien et arrête la consommation', () => {
    const s = run(base(), ['material.save', { id: 'choco', name: 'Chocolat', stock: 10, price: 60000 }], ['recipe.save', { productId: 'pot', yield: 10, items: [{ m: 'choco', q: 0.5 }] }], ['production.done', { id: 'b1', productId: 'pot', q: 20, date: D }]);
    expect(s.materials.choco.stock).toBe(9); expect(costOf(s, 'pot')).toBe(3000);
    run(s, ['settings.save', { recipes: false }], ['production.done', { id: 'b2', productId: 'pot', q: 20, date: D }]);
    expect(s.materials.choco.stock).toBe(9); expect(costOf(s, 'pot')).toBeUndefined();
    run(s, ['settings.save', { recipes: true }]); expect(costOf(s, 'pot')).toBe(3000);
  });
});

describe('droits', () => {
  it('le livreur ne peut ni facturer ni changer un prix', () => {
    expect(() => check('invoice.issue', { id: 'f' }, 'livreur')).toThrow('rôle');
    expect(() => check('batch', { actions: [{ type: 'client.price', payload: { clientId: 'a', productId: 'b', price: 1 } }] }, 'livreur')).toThrow('rôle');
    expect(() => check('stop.done', { id: 'a', delivered: [] }, 'comptable')).toThrow('rôle');
  });
});

describe('démo', () => {
  const now = today();
  for (const b of ['thedate', 'tamz'] as const) {
    const s = emptyState(b, BRANDS[b].settings), evs = seed(b, now); evs.forEach((e) => applyMut(s, e));
    it(`${b} : le rejeu donne le même état, le stock tient, les questions s'exécutent`, () => {
      const again = emptyState(b, BRANDS[b].settings); evs.forEach((e) => applyMut(again, e)); expect(again).toEqual(s);
      expect(Object.values(s.stock).filter((q) => q < 0)).toEqual([]);
      const qs = questions(s, now, { sami: 'Sami', walid: 'Walid', leila: 'Leïla' });
      console.log(b, evs.length, 'événements', Math.round(JSON.stringify(s).length / 1024), 'Ko');
      for (const q of qs) { console.log('-', q.text, '|', q.detail ?? '', '|', q.choices.map((c) => c.label).join(' / ')); for (const c of q.choices) { const a = answerAction(q, c); const n = apply(s, { id: 'x', at: new Date().toISOString(), by: 'slim', type: a.type, payload: check(a.type, a.payload, 'manager') }); expect(questions(n.state, now, {}).find((y) => y.id === q.id)).toBeUndefined(); } }
      expect(qs.length).toBeGreaterThan(3);
      const acc = accounts(s); console.log(Object.entries(acc).map(([c, a]) => `${c}:${Math.round(a.balance / 1000)}`).join(' '), supply(s, now, addDays(now, 7)).filter((x) => x.make).map((x) => x.p + ' ' + x.make));
    });
    it(`${b} : commandes attendues et âge des dettes`, () => {
      const es = expectedOrders(s, now); expect(es.length).toBeGreaterThan(5); expect(new Set(es.map((e) => e.clientId)).size).toBe(es.length);
      expect(es.some((e) => Object.values(s.clients).some((c) => c.parent === e.clientId))).toBe(false);
      const first = es.findIndex((e) => s.clients[e.clientId].mode !== 'commande'); if (first >= 0) expect(es.slice(first).every((e) => s.clients[e.clientId].mode !== 'commande')).toBe(true);
      expect(es.some((e) => e.lines.length && e.due)).toBe(true);
      for (const a of Object.values(accounts(s))) { const g = aging(a, now); expect(g.unbilled + g.coming + g.late + g.old).toBe(g.total); if (a.balance > 0) expect(Math.abs(g.total - a.balance)).toBeLessThan(200); }
    });
    it(`${b} : le livreur ne reçoit ni coûts, ni factures, ni marges`, () => {
      const p = project(s, USERS.find((u) => u.role === 'livreur' && u.brands[0] === b)!);
      expect(JSON.stringify(p)).not.toMatch(/"cost"|"mf":"[^0]/); expect(p.invoices).toEqual({}); expect(p.purchases).toEqual({}); expect(Object.keys(p.stops).length).toBeGreaterThan(3);
    });
  }
});

describe('calendrier', () => {
  const plan = (id: string, clientId: string, x: object = {}): [string, any] => ['stop.plan', { id, clientId, date: D, driverId: 'sami', lines: [], ...x }];
  const order = (s: State) => stopsOn(s, D, 'sami').map((x) => x.id).join('');
  it('sans heure, les arrêts s’estiment à la suite ; une heure posée replace l’arrêt dans la route', () => {
    const s = run(base(), plan('a', 'lac'), plan('b', 'menzah'), plan('c', 'epi'));
    expect([...timeline(stopsOn(s, D)).values()].map(toTime)).toEqual(['08:40', '09:20', '10:00']);
    run(s, ['stop.update', { id: 'a', time: '14:00' }]); expect(order(s)).toBe('bca'); expect(toTime(timeline(stopsOn(s, D)).get('a')!)).toBe('14:00');
    run(s, ['stop.update', { id: 'a', time: null }]); expect(s.stops.a.time).toBeUndefined();
  });
  it('ce qui manque se compte jour après jour, fabrications comprises', () => {
    const s = run(base(), plan('a', 'lac', { lines: [{ p: 'pot', q: 1e4 }] }), plan('b', 'menzah', { date: addDays(D, 1), lines: [{ p: 'pot', q: 10 }] })), have = s.stock.pot ?? 0, m = shortages(s, D, addDays(D, 2));
    expect(m.get(D)).toEqual([{ p: 'pot', q: 1e4 - have }]); expect(m.get(addDays(D, 1))).toEqual([{ p: 'pot', q: 10 }]);
    const t = run(s, ['task.save', { kind: 'production', productId: 'pot', q: 10, date: addDays(D, 1) }]);
    expect(shortages(t, D, addDays(D, 2)).has(addDays(D, 1))).toBe(false);
  });
  it('un paiement montre d’avance ce qu’il règle', () => {
    const it = (id: string, left: number) => ({ id, kind: 'facture' as const, label: id, date: D, due: D, total: left, left }), a = { items: [it('f1', 100), it('f2', 50)] } as any;
    expect(settles(a, 120).rows.map((r: any) => [r.item.id, r.left])).toEqual([['f1', 0], ['f2', 30]]);
    expect(settles(a, 160, 'f2')).toMatchObject({ rest: 10, rows: [{ item: { id: 'f2' } }, { item: { id: 'f1' } }] });
  });
  it('échanger deux arrêts ne retire pas l’heure du premier', () => {
    const s = run(base(), plan('a', 'lac', { time: '09:00' }), plan('b', 'menzah'), plan('c', 'epi')); applyMut(s, ev('route.order', { date: D, driverId: 'sami', ids: ['a', 'c', 'b'] }));
    expect(s.stops.a.time).toBe('09:00');
  });
  it('un arrêt validé tard le soir ne pousse pas les suivants dans la nuit', () => {
    const s = run(base(), plan('a', 'lac'), plan('b', 'menzah')); applyMut(s, ev('stop.done', { id: 'a', delivered: [] }, 'sami', `${D}T21:11:00Z`));
    expect(toTime(timeline(stopsOn(s, D)).get('b')!)).toBe('08:40');
  });
  it('changer de jour garde l’heure et la place', () => {
    const N = addDays(D, 1), s = run(base(), plan('a', 'lac', { time: '09:00' }), plan('b', 'menzah', { date: N }), plan('c', 'epi', { date: N, time: '15:00' }), ['stop.update', { id: 'a', date: N }]);
    expect(s.stops.a.time).toBe('09:00'); const l = stopsOn(s, N).map((x) => x.id); expect(l.indexOf('a')).toBeLessThan(l.indexOf('c'));
  });
  it('si Sami réordonne, une heure devenue fausse disparaît', () => {
    const s = run(base(), plan('a', 'lac', { time: '09:00' }), plan('b', 'menzah', { time: '11:00' }), ['route.order', { date: D, driverId: 'sami', ids: ['b', 'a'] }, 'sami']);
    expect(order(s)).toBe('ba'); const t = timeline(stopsOn(s, D)); expect(t.get('b')!).toBeLessThan(t.get('a')!);
  });
  it('une tâche perd sa date puis la retrouve', () => {
    const s = run(base(), ['task.save', { id: 't', title: 'Appeler', kind: 'tache', date: D, time: '10:00' }], ['task.save', { id: 't', date: null, time: null }]);
    expect(s.tasks.t.date).toBeUndefined(); expect(s.tasks.t.time).toBeUndefined(); expect(s.tasks.t.title).toBe('Appeler');
  });
});
