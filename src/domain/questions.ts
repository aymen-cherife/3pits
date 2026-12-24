import type { Day, Id, State } from './types';
import { accounts, cashHeld, clientName, lastVisits, linesTTC, rootOf, suggestRefill, supply, unbilledStops, vanLines, withLate } from './select';
import { lineText, restOf } from './actions';
import { addDays, diffDays, dt, dt0, plural, qty, sayDay, sum, uid, units, weekStart, weekday } from './util';

/**
 * Les questions du matin. Des règles fixes repèrent les trous : l'IA n'invente jamais un problème.
 * Chaque réponse exécute l'action, donc répondre suffit.
 */
export interface Choice {
  label: string; tone?: 'main' | 'soft';
  actions?: { type: string; payload: any }[];
  /** Ne plus poser avant ce jour. Sans date : question close. */
  until?: Day;
  /** Ouvre un écran quand la réponse demande une saisie. */
  open?: string;
  /** Phrase confiée à Jarvis. */
  say?: string;
}
export interface Question { id: string; icon: 'livraison' | 'argent' | 'stock' | 'achat' | 'client' | 'van' | 'question' | 'jarvis'; text: string; detail?: string; choices: Choice[]; rank: number; ref?: string; reply?: string }

const workday = (d: Day) => (weekday(d) === 6 ? addDays(d, 1) : d);

export function questions(s: State, now: Day, names: Record<Id, string>): Question[] {
  const out: Question[] = [];
  const tomorrow = workday(addDays(now, 1));
  const push = (q: Question) => {
    const a = s.answers[q.id];
    if (a && (!a.until || a.until > now)) return;
    out.push(q);
  };
  const who = (id?: Id) => (id && names[id]) || 'le livreur';

  for (const x of Object.values(s.stops)) {
    const n = clientName(s, x.clientId);
    if (x.status === 'prevu' && x.date < now && x.date >= addDays(now, -14)) {
      const c = s.clients[x.clientId], simple = x.planned.length > 0 && c?.mode !== 'depot';
      push({
        id: `late:${x.id}`, rank: 100 - diffDays(now, x.date), icon: 'livraison', ref: `stop:${x.id}`,
        text: simple ? `${n}, livré ${sayDay(x.date, now)} ?` : `${who(x.driverId)} est passé chez ${n} ${sayDay(x.date, now)} ?`, detail: x.planned.length ? lineText(s, x.planned) : 'Passage de tournée',
        choices: [
          simple ? { label: 'Oui, tout livré', tone: 'main', actions: [{ type: 'stop.done', payload: { id: x.id, delivered: x.planned } }] } : { label: 'Oui, je saisis', tone: 'main', open: `/passage/${x.id}` },
          { label: `Non, ${sayDay(tomorrow, now)}`, actions: [{ type: 'stop.update', payload: { id: x.id, date: tomorrow } }] },
          { label: 'Annuler', actions: [{ type: 'stop.cancel', payload: { id: x.id } }] },
        ],
      });
    }
    if (x.status === 'fait' && x.rest === 'ouvert') {
      const left = restOf(x);
      push({
        id: `rest:${x.id}`, rank: 90, icon: 'livraison', ref: `stop:${x.id}`,
        text: `${n} a pris ${qty(units(x.result!.delivered))} sur ${qty(units(x.planned))}. Et le reste ?`, detail: lineText(s, left),
        choices: [
          { label: `Livrer ${sayDay(tomorrow, now)}`, tone: 'main', actions: [{ type: 'stop.rest', payload: { id: x.id, date: tomorrow, newId: `${x.id}r` } }] },
          { label: 'Laisser tomber', actions: [{ type: 'stop.rest', payload: { id: x.id, newId: `${x.id}r` } }] },
        ],
      });
    }
    if (x.status === 'ferme' && x.date >= addDays(now, -7) && !Object.values(s.stops).some((y) => y.fromId === x.id)) push({
      id: `closed:${x.id}`, rank: 80, icon: 'livraison', ref: `client:${x.clientId}`, text: `${n} était fermé ${sayDay(x.date, now)}. On y retourne quand ?`, detail: x.planned.length ? lineText(s, x.planned) : undefined,
      choices: [
        { label: sayDay(tomorrow, now)[0].toUpperCase() + sayDay(tomorrow, now).slice(1), tone: 'main', actions: [{ type: 'stop.plan', payload: { id: uid(), clientId: x.clientId, date: tomorrow, driverId: x.driverId, lines: x.planned } }] },
        { label: 'Dans une semaine', actions: [{ type: 'stop.plan', payload: { id: uid(), clientId: x.clientId, date: addDays(now, 7), driverId: x.driverId, lines: x.planned } }] },
        { label: 'Laisser tomber' },
      ],
    });
  }

  for (const [d, v] of Object.entries(s.vans)) {
    const left = vanLines(s, d).filter((l) => l.q > 0);
    if (left.length && v.date && v.date < now) push({
      id: `van:${d}:${v.date}`, rank: 88, icon: 'van', text: `${who(d)} avait encore ${plural(units(left), 'article')} dans le van ${sayDay(v.date, now)}. Rentrés au dépôt ?`, detail: lineText(s, left),
      choices: [
        { label: 'Oui, au dépôt', tone: 'main', actions: [{ type: 'van.back', payload: { driverId: d, date: v.date, counted: left } }] },
        { label: 'Il les garde', until: addDays(now, 1) },
      ],
    });
  }
  for (const r of Object.values(s.routes)) if (r.back && r.date >= addDays(now, -10)) {
    if (r.back.gap.length && !r.back.solved) {
      const g = r.back.gap, n = sum(g, (l) => l.q);
      push({
        id: `gap:${r.id}`, rank: 85, icon: 'van', text: n < 0 ? `Il manquait ${plural(-n, 'article')} au retour de ${who(r.driverId)} ${sayDay(r.date, now)}.` : `${who(r.driverId)} a rentré ${plural(n, 'article')} de trop ${sayDay(r.date, now)}.`, detail: lineText(s, g.map((l) => ({ ...l, q: Math.abs(l.q) }))),
        choices: [
          { label: n < 0 ? 'Perdus ou cassés' : 'Garder ce compte', tone: 'main', actions: [{ type: 'route.solve', payload: { driverId: r.driverId, date: r.date, lost: true } }] },
          { label: 'Erreur de comptage', actions: [{ type: 'route.solve', payload: { driverId: r.driverId, date: r.date, lost: false } }] },
        ],
      });
    }
  }
  for (const d of new Set(Object.values(s.routes).map((r) => r.driverId))) {
    const held = cashHeld(s, d);
    const last = Object.values(s.routes).filter((r) => r.driverId === d && r.back).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (held > 500 && last && last.back!.cash > 500 && !s.vans[d]?.loadedAt) push({
      id: `cash:${d}:${last.date}`, rank: 84, icon: 'argent', text: `${who(d)} a encore ${dt(held)} en espèces. Il te les a remis ?`, detail: `Encaissés en tournée, pas encore notés chez toi`,
      choices: [
        { label: 'Oui, reçus', tone: 'main', actions: [{ type: 'cash.handover', payload: { driverId: d, amount: held, date: now } }] },
        { label: 'Gasoil', actions: [{ type: 'purchase.add', payload: { id: uid(), supplier: '', kind: 'frais', label: 'Gasoil', lines: [], total: held, date: now, paid: true } }, { type: 'cash.handover', payload: { driverId: d, amount: held, date: now } }] },
        { label: 'Pas encore', until: addDays(now, 1) },
      ],
    });
  }

  for (const t of Object.values(s.tasks)) if (t.kind === 'recup' && !t.done && t.date && t.date <= now) {
    const what = t.lines?.map((l) => `${qty(l.q)} ${s.materials[l.m]?.unit ?? ''} de ${s.materials[l.m]?.name ?? '?'}`.toLowerCase()).join(', ');
    push({
      id: `pick:${t.id}:${t.date}`, rank: 82, icon: 'achat', ref: `task:${t.id}`, text: `${t.date < now ? 'Tu as récupéré' : "Tu récupères aujourd'hui"} ${what ? `les ${what}` : t.title.toLowerCase()}${t.supplier ? ` chez ${t.supplier}` : ''} ?`,
      choices: [
        { label: "C'est fait", tone: 'main', actions: [{ type: 'purchase.add', payload: { id: uid(), supplier: t.supplier ?? '', kind: 'matiere', lines: t.lines ?? [], total: 0, date: now, paid: false, taskId: t.id } }] },
        { label: sayDay(tomorrow, now)[0].toUpperCase() + sayDay(tomorrow, now).slice(1), actions: [{ type: 'task.save', payload: { id: t.id, date: tomorrow } }] },
      ],
    });
  }
  for (const a of Object.values(s.asks)) if (!a.reply && a.from && (!a.day || a.day === now)) push({
    id: `ask:${a.id}`, rank: a.ai ? 60 : 78, icon: a.ai ? 'jarvis' : 'question', text: a.text, detail: a.ai ? undefined : `${who(a.from)} attend ta réponse`, ref: a.ref, reply: a.ai ? undefined : a.id,
    choices: [...(a.options ?? []).map((o, i) => ({ label: o.label, say: o.say, tone: i ? undefined : ('main' as const) })), ...(a.ai ? [{ label: 'Passer' }] : [])],
  });

  // Production manquante pour les commandes à venir.
  const until = addDays(weekStart(now), 6) < addDays(now, 2) ? addDays(now, 3) : addDays(weekStart(now), 6);
  const short = supply(s, now, until).filter((x) => x.make > 0 && s.products[x.p]);
  if (short.length) {
    const first = short.map((x) => x.rows.map((r) => r.stop.date).sort()[0]).sort()[0], when = addDays(first, -1) < now ? now : addDays(first, -1);
    push({
      id: `make:${now}:${short.map((x) => x.p + x.make).join()}`, rank: 86, icon: 'stock', text: `Il manque ${short.slice(0, 2).map((x) => `${qty(x.make)} ${s.products[x.p].name}`).join(' et ')}${short.length > 2 ? ` et ${short.length - 2} autres` : ''} pour les commandes de ${sayDay(first, now)}.`,
      detail: 'Je mets la fabrication au planning ?',
      choices: [
        { label: `Oui, ${sayDay(when, now)}`, tone: 'main', actions: short.map((x) => ({ type: 'task.save', payload: { kind: 'production', productId: x.p, q: x.make, date: when } })) },
        { label: 'Je gère', until: addDays(now, 1) },
      ],
    });
  }
  for (const [p, q] of Object.entries(s.stock)) if (q < 0 && s.products[p]) push({
    id: `neg:${p}:${q}`, rank: 70, icon: 'stock', ref: `product:${p}`, text: `${s.products[p].name} est à ${qty(q)} en stock. Il en reste combien en vrai ?`, choices: [{ label: 'Recompter', tone: 'main', open: `/stock/${p}?compter` }],
  });
  for (const m of Object.values(s.materials)) if (!m.archived && m.low > 0 && m.stock <= m.low && !Object.values(s.tasks).some((t) => t.kind === 'recup' && !t.done && t.lines?.some((l) => l.m === m.id))) push({
    id: `mat:${m.id}`, rank: 58, icon: 'achat', ref: `material:${m.id}`, text: `Il reste ${qty(Math.max(0, m.stock))} ${m.unit} de ${m.name.toLowerCase()}. On en rachète ?`, detail: m.supplier ? `D'habitude chez ${m.supplier}` : undefined,
    choices: [
      { label: `Oui, ${sayDay(tomorrow, now)}`, tone: 'main', actions: [{ type: 'task.save', payload: { kind: 'recup', supplier: m.supplier, lines: [{ m: m.id, q: Math.max(1, Math.round(m.low * 3)) }], date: tomorrow } }] },
      { label: 'Pas maintenant', until: addDays(now, 4) },
    ],
  });

  const acc = withLate(accounts(s), now);
  for (const [id, a] of Object.entries(acc).filter(([, a]) => a.lateDays >= 15 && a.late > 100_000).sort((x, y) => y[1].late - x[1].late).slice(0, 2)) push({
    id: `due:${id}`, rank: 65, icon: 'argent', ref: `client:${id}`, text: `${clientName(s, id)} doit ${dt0(a.late)}, en retard de ${a.lateDays} jours. Tu l'appelles ?`,
    choices: [
      { label: "Oui, aujourd'hui", tone: 'main', actions: [{ type: 'task.save', payload: { kind: 'appel', title: `Appeler ${clientName(s, id)} pour ${dt0(a.late)}`, clientId: id, date: now } }], until: addDays(now, 5) },
      { label: "C'est payé", open: `/encaisser?client=${id}` },
      { label: 'La semaine prochaine', until: addDays(now, 7) },
    ],
  });

  const groups = new Map<Id, ReturnType<typeof unbilledStops>>();
  for (const x of unbilledStops(s)) { const r = rootOf(s, x.clientId), c = s.clients[r]; if (c && (c.kind === 'enseigne' || c.kind === 'pro') && x.date < now) groups.set(r, [...(groups.get(r) ?? []), x]); }
  if (groups.size) {
    const all = [...groups.values()].flat();
    push({
      id: `bill:${all.map((x) => x.id).sort().join().slice(0, 150)}`, rank: 62, icon: 'argent', text: `${plural(all.length, 'livraison')} pas encore facturée${all.length > 1 ? 's' : ''}, ${dt0(sum(all, (x) => linesTTC(x.result!.sold)))}. Je prépare ${groups.size > 1 ? `les ${groups.size} factures` : 'la facture'} ?`, detail: [...groups.keys()].map((g) => clientName(s, g)).join(', '),
      choices: [
        { label: 'Oui, prépare', tone: 'main', actions: [...groups].map(([g, xs]) => ({ type: 'invoice.create', payload: { id: uid(), clientId: g, stopIds: xs.map((x) => x.id) } })), open: '/argent?vue=brouillons' },
        { label: 'Fin du mois', until: addDays(now, Math.max(1, Math.min(7, 30 - Number(now.slice(8))))) },
      ],
    });
  }

  const quiet = Object.values(s.clients).filter((c) => !c.archived && c.every && !Object.values(s.stops).some((x) => x.clientId === c.id && x.status === 'prevu')).map((c) => ({ c, last: lastVisits(s, c.id, 1)[0] })).filter((x) => x.last && diffDays(now, x.last.date) > x.c.every! * 1.4)
    .sort((a, b) => diffDays(now, b.last.date) / b.c.every! - diffDays(now, a.last.date) / a.c.every!)[0];
  if (quiet) push({
    id: `quiet:${quiet.c.id}`, rank: 50, icon: 'client', ref: `client:${quiet.c.id}`, text: `Personne n'est passé chez ${quiet.c.name} depuis ${diffDays(now, quiet.last.date)} jours. On l'ajoute à la tournée ?`, detail: `D'habitude tous les ${quiet.c.every} jours${suggestRefill(s, quiet.c.id).length ? `, il prend ${lineText(s, suggestRefill(s, quiet.c.id).slice(0, 2))}` : ''}`,
    choices: [
      { label: `Oui, ${sayDay(tomorrow, now)}`, tone: 'main', actions: [{ type: 'stop.plan', payload: { id: uid(), clientId: quiet.c.id, date: tomorrow, driverId: quiet.last.driverId, lines: [] } }] },
      { label: 'Plus tard', until: addDays(now, 5) },
    ],
  });
  const noPrice = Object.values(s.purchases).filter((p) => !p.total);
  if (noPrice.length) push({
    id: `price:${noPrice.map((p) => p.id).join().slice(0, 150)}`, rank: 48, icon: 'achat', ref: `purchase:${noPrice[0].id}`, text: `Combien a coûté l'achat ${noPrice[0].supplier ? `chez ${noPrice[0].supplier} ` : ''}de ${sayDay(noPrice[0].date, now)} ?`, detail: noPrice[0].lines.map((l) => `${qty(l.q)} ${s.materials[l.m]?.unit} de ${s.materials[l.m]?.name}`).join(', '),
    choices: [{ label: 'Saisir le prix', tone: 'main', open: `/achat/${noPrice[0].id}` }, { label: 'Plus tard', until: addDays(now, 2) }],
  });
  return out.sort((a, b) => b.rank - a.rank);
}

/** Transforme une réponse en action unique : l'effet et la réponse s'annulent ensemble. */
export const answerAction = (q: Question, c: Choice) => ({
  type: 'batch', payload: { actions: [...(c.actions ?? []), { type: 'question.answer', payload: { qid: q.id, choice: c.label, ...(c.until ? { until: c.until } : {}) } }] },
});
