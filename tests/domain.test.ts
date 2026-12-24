import { describe, expect, it } from 'vitest';
import { apply, applyMut, check, emptyState } from '../src/domain/actions';
import { BRANDS, seed, USERS } from '../src/domain/seed';
import { accounts, costOf, linesTTC, supply, totals } from '../src/domain/select';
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
    it(`${b} : le livreur ne reçoit ni coûts, ni factures, ni marges`, () => {
      const p = project(s, USERS.find((u) => u.role === 'livreur' && u.brands[0] === b)!);
      expect(JSON.stringify(p)).not.toMatch(/"cost"|"mf":"[^0]/); expect(p.invoices).toEqual({}); expect(p.purchases).toEqual({}); expect(Object.keys(p.stops).length).toBeGreaterThan(3);
    });
  }
});
