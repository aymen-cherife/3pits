import type { State, User } from '@/domain/types';
import { DomainError } from '@/domain/types';
import { accounts, clientName, costOf, invoiceTotal, lastVisits, linesTTC, rootOf, sales, stopsOn, supply, vanLines, withLate, cashHeld } from '@/domain/select';
import { lineText } from '@/domain/actions';
import { questions } from '@/domain/questions';
import { addDays, dayOf, diffDays, dt, dt0, hour, longDay, monthOf, norm, qty, sayDay, sum, ttc, units, weekStart } from '@/domain/util';

const D = (m: number) => Math.round(m) / 1000;
type Row = Record<string, string | number | boolean | undefined>;

/** Jeux de données à plat, en français et en dinars, pour les questions libres. */
export const DATASETS: Record<string, { desc: string; rows: (s: State, now: string, team: User[]) => Row[] }> = {
  ventes: { desc: 'date, mois, semaine, client, enseigne, zone, produit, categorie, quantite, montant_ht, marge_ht', rows: (s) => sales(s).map((x) => { const c = s.clients[x.clientId], cost = x.p ? costOf(s, x.p) : undefined; return { date: x.date, mois: monthOf(x.date), semaine: weekStart(x.date), client: c?.name, enseigne: clientName(s, rootOf(s, x.clientId)), zone: c?.area, produit: x.p ? s.products[x.p]?.name : 'Autre', categorie: x.p ? s.products[x.p]?.cat : '', quantite: x.q, montant_ht: D(x.ht), marge_ht: cost === undefined ? undefined : D(x.ht - cost * x.q) }; }) },
  livraisons: { desc: 'id, date, semaine, client, enseigne, livreur, statut (prevu, fait, ferme, annule), heure, prevu, livre, unites_livrees, vendu_ttc, encaisse, facturee, exceptionnelle', rows: (s, _n, team) => Object.values(s.stops).map((x) => ({ id: x.id, date: x.date, semaine: weekStart(x.date), client: clientName(s, x.clientId), enseigne: clientName(s, rootOf(s, x.clientId)), livreur: team.find((u) => u.id === x.driverId)?.name, statut: x.status, heure: x.result ? hour(x.result.at) : x.promise, prevu: lineText(s, x.planned), livre: x.result ? lineText(s, x.result.delivered) : '', unites_livrees: x.result ? units(x.result.delivered) : 0, vendu_ttc: x.result ? D(linesTTC(x.result.sold)) : 0, encaisse: D(x.result?.paid?.amount ?? 0), facturee: !!x.invoiceId, exceptionnelle: !!x.special })) },
  factures: { desc: 'id, numero, type (facture, avoir), client, date, mois, echeance, total_ttc, reste, retard_jours, statut (brouillon, emise), envoyee', rows: (s, now) => { const left = new Map(Object.values(accounts(s)).flatMap((a) => a.items.map((i) => [i.id, i.left] as const))); return Object.values(s.invoices).map((i) => ({ id: i.id, numero: i.number, type: i.type, client: clientName(s, i.clientId), date: i.date, mois: monthOf(i.date), echeance: i.due, total_ttc: D(invoiceTotal(i)), reste: D(left.get(i.id) ?? 0), retard_jours: left.get(i.id) && i.due < now ? diffDays(now, i.due) : 0, statut: i.status, envoyee: !!i.sent?.length })); } },
  paiements: { desc: 'date, mois, client, montant, moyen, reference, par_livreur', rows: (s) => Object.values(s.payments).map((p) => ({ date: p.date, mois: monthOf(p.date), client: clientName(s, p.clientId), montant: D(p.amount), moyen: p.method, reference: p.ref, par_livreur: !!p.driverId })) },
  achats: { desc: 'id, date, mois, fournisseur, type (matiere, frais), detail, total_ttc, paye, facture_jointe', rows: (s) => Object.values(s.purchases).map((p) => ({ id: p.id, date: p.date, mois: monthOf(p.date), fournisseur: p.supplier, type: p.kind, detail: p.label || p.lines.map((l) => `${qty(l.q)} ${s.materials[l.m]?.unit} ${s.materials[l.m]?.name}`).join(', '), total_ttc: D(p.total), paye: p.paid, facture_jointe: !!p.file })) },
  stock: { desc: 'id, produit, categorie, depot, seuil, prix_ht, prix_ttc, cout, conservation_jours, poids, ingredients', rows: (s) => Object.values(s.products).filter((p) => !p.archived).map((p) => ({ id: p.id, produit: p.name, categorie: p.cat, depot: s.stock[p.id] ?? 0, seuil: p.low, prix_ht: D(p.price), prix_ttc: D(ttc(p.price, p.tva)), cout: costOf(s, p.id) === undefined ? undefined : D(costOf(s, p.id)!), conservation_jours: p.shelfDays, poids: p.weight, ingredients: p.ingredients })) },
  matieres: { desc: 'id, matiere, unite, stock, seuil, prix, fournisseur', rows: (s) => Object.values(s.materials).map((m) => ({ id: m.id, matiere: m.name, unite: m.unit, stock: m.stock, seuil: m.low, prix: D(m.price ?? 0), fournisseur: m.supplier })) },
  clients: { desc: 'id, client, enseigne, type, mode, zone, doit, en_retard, jours_de_retard, dernier_passage, jours_sans_passage, rythme_jours', rows: (s, now) => { const acc = withLate(accounts(s), now); return Object.values(s.clients).filter((c) => !c.archived).map((c) => { const l = lastVisits(s, c.id, 1)[0], a = c.parent ? undefined : acc[c.id]; return { id: c.id, client: c.name, enseigne: c.parent ? clientName(s, c.parent) : undefined, type: c.kind, mode: c.mode, zone: c.area, doit: D(a?.balance ?? 0), en_retard: D(a?.late ?? 0), jours_de_retard: a?.lateDays ?? 0, dernier_passage: l?.date, jours_sans_passage: l ? diffDays(now, l.date) : undefined, rythme_jours: c.every }; }); } },
  depots: { desc: 'client, zone, produit, en_rayon (marchandise laissée en dépôt chez le client)', rows: (s) => Object.entries(s.shelf).flatMap(([c, sh]) => Object.entries(sh).map(([p, n]) => ({ client: clientName(s, c), zone: s.clients[c]?.area, produit: s.products[p]?.name, en_rayon: n }))) },
  fabrications: { desc: 'date, produit, quantite, lot, perime_le', rows: (s) => s.batches.map((b) => ({ date: b.date, produit: s.products[b.productId]?.name, quantite: b.q, lot: b.lot, perime_le: b.expires })) },
  taches: { desc: 'id, titre, type, date, heure, faite_le, qui, client', rows: (s, _n, team) => Object.values(s.tasks).map((t) => ({ id: t.id, titre: t.title, type: t.kind, date: t.date, heure: t.time, faite_le: t.done, qui: team.find((u) => u.id === t.who)?.name, client: t.clientId && clientName(s, t.clientId) })) },
  historique: { desc: 'id, date, heure, qui, action, jarvis', rows: (s, _n, team) => s.log.map((l) => ({ id: l.id, date: dayOf(l.at), heure: hour(l.at), qui: team.find((u) => u.id === l.by)?.name, action: l.text, jarvis: !!l.via })) },
};

export interface Query { source: string; filtres?: { champ: string; op: string; valeur: any }[]; grouper?: string[]; mesures?: { op: string; champ?: string }[]; colonnes?: string[]; tri?: { champ: string; sens?: 'asc' | 'desc' }; limite?: number }
export function consult(s: State, now: string, team: User[], q: Query) {
  const set = DATASETS[q.source]; if (!set) throw new DomainError(`Source inconnue. Choix : ${Object.keys(DATASETS).join(', ')}`);
  let rows = set.rows(s, now, team);
  const known = new Set(set.desc.replace(/\([^)]*\)/g, '').split(',').map((x) => x.trim()));
  const ck = (f: string) => { if (!known.has(f)) throw new DomainError(`Champ « ${f} » inconnu dans ${q.source}. Champs : ${[...known].join(', ')}`); return f; };
  for (const f of q.filtres ?? []) {
    const c = ck(f.champ), num = typeof f.valeur === 'number', n = (x: any) => (num ? Number(x ?? 0) : norm(String(x ?? '')).replace(/ /g, '-')), v = n(f.valeur);
    const test: Record<string, (x: any) => boolean> = { '=': (x) => n(x) === v, '!=': (x) => n(x) !== v, '>': (x) => x !== undefined && n(x) > v, '<': (x) => x !== undefined && n(x) < v, '>=': (x) => x !== undefined && n(x) >= v, '<=': (x) => x !== undefined && n(x) <= v, contient: (x) => String(n(x)).includes(String(v)) };
    if (!test[f.op]) throw new DomainError(`Opérateur inconnu : ${f.op}`); rows = rows.filter((r) => test[f.op](r[c]));
  }
  const total = rows.length;
  if (q.grouper?.length || q.mesures?.length) {
    const g = new Map<string, Row[]>(); (q.grouper ?? []).forEach(ck);
    for (const r of rows) { const k = JSON.stringify((q.grouper ?? []).map((x) => r[x])); g.set(k, [...(g.get(k) ?? []), r]); }
    rows = [...g.values()].map((rs) => {
      const out: Row = Object.fromEntries((q.grouper ?? []).map((x) => [x, rs[0][x]]));
      for (const m of q.mesures?.length ? q.mesures : [{ op: 'nombre' }]) {
        const vals = m.champ ? rs.map((r) => Number(r[ck(m.champ!)] ?? 0)) : [], k = m.op === 'nombre' ? 'nombre' : `${m.op}_${m.champ}`;
        if (m.op !== 'nombre' && !m.champ) throw new DomainError('Cette mesure a besoin d’un champ');
        out[k] = m.op === 'nombre' ? rs.length : m.op === 'moyenne' ? Math.round((sum(vals, (x) => x) / vals.length) * 1000) / 1000 : m.op === 'min' ? Math.min(...vals) : m.op === 'max' ? Math.max(...vals) : Math.round(sum(vals, (x) => x) * 1000) / 1000;
      }
      return out;
    });
  }
  if (q.tri) { const { champ, sens } = q.tri, k = sens === 'asc' ? 1 : -1; rows.sort((a, b) => (typeof a[champ] === 'number' ? Number(a[champ]) - Number(b[champ] ?? 0) : String(a[champ] ?? '').localeCompare(String(b[champ] ?? ''))) * k); }
  const lim = Math.min(q.limite ?? 30, 60), cols = q.colonnes?.filter((c) => known.has(c));
  return { lignes_trouvees: total, resultat: rows.slice(0, lim).map((r) => (cols?.length && !q.grouper ? Object.fromEntries(cols.map((c) => [c, r[c]])) : r)), ...(rows.length > lim ? { coupe: `${rows.length - lim} lignes de plus` } : {}) };
}

export function sheet(s: State, kind: string, id: string, now: string, team: User[]): string {
  const who = (i?: string) => team.find((u) => u.id === i)?.name ?? '';
  if (kind === 'client' && s.clients[id]) {
    const c = s.clients[id], a = withLate(accounts(s), now)[rootOf(s, id)], sh = Object.entries(s.shelf[id] ?? {}).map(([p, q]) => ({ p, q }));
    const next = Object.values(s.stops).filter((x) => x.clientId === id && x.status === 'prevu').sort((x, y) => x.date.localeCompare(y.date)).slice(0, 4);
    return [`CLIENT ${c.name} [${id}] : ${c.kind}, ${c.mode}${c.parent ? `, enseigne ${clientName(s, c.parent)}` : ''}, ${c.area ?? ''} ${c.address ?? ''}, tél ${c.phone ?? '?'}, paiement à ${c.terms} j${c.every ? `, rythme ${c.every} j` : ''}`,
      c.contacts.length ? `Contacts : ${c.contacts.map((x) => `${x.name} (${x.role ?? ''}) ${x.phone ?? ''}`).join(' ; ')}` : '', c.email ? `E-mail : ${c.email}` : '', c.note ? `Note : ${c.note}` : '', c.driverNote ? `Consigne livreur : ${c.driverNote}` : '',
      a ? `Compte${c.parent ? " (toute l'enseigne)" : ''} : doit ${dt(a.balance)}, dont non facturé ${dt(a.unbilled)}, en retard ${dt(a.late)} (${a.lateDays} j). Ouvert : ${a.items.filter((i) => i.left > 0).slice(0, 8).map((i) => `${i.label} [${i.id}] du ${i.date} reste ${dt(i.left)}`).join(' ; ')}` : 'Aucun mouvement d’argent',
      sh.length ? `En rayon (dépôt) : ${lineText(s, sh)}` : '', Object.keys(c.prices).length ? `Prix négociés HT : ${Object.entries(c.prices).map(([p, m]) => `${s.products[p]?.name} ${D(m)}`).join(', ')}` : '',
      `Derniers passages : ${lastVisits(s, id, 5).map((x) => `${x.date} livré ${lineText(s, x.result!.delivered) || 'rien'}, vendu ${dt(linesTTC(x.result!.sold))}`).join(' | ') || 'aucun'}`, next.length ? `À venir : ${next.map((x) => `[${x.id}] ${x.date} ${lineText(s, x.planned) || 'passage'}`).join(' | ')}` : ''].filter(Boolean).join('\n');
  }
  if (kind === 'product' && s.products[id]) {
    const p = s.products[id], c = costOf(s, id), r = s.recipes[id];
    return [`PRODUIT ${p.name} [${id}] : ${p.cat}, ${D(p.price)} DT HT (${D(ttc(p.price, p.tva))} TTC), stock dépôt ${qty(s.stock[id] ?? 0)}, seuil ${p.low}${c !== undefined ? `, coût ${D(c)} DT` : ''}`, p.ingredients ? `Ingrédients : ${p.ingredients}` : '', r && s.settings.recipes ? `Recette pour ${r.yield} : ${r.items.map((i) => `${qty(i.q)} ${s.materials[i.m]?.unit} ${s.materials[i.m]?.name}`).join(', ')}` : '',
      `Prix particuliers HT : ${Object.values(s.clients).filter((x) => x.prices[id] !== undefined).map((x) => `${x.name} ${D(x.prices[id])}`).join(', ') || 'aucun'}`].filter(Boolean).join('\n');
  }
  if (kind === 'stop' && s.stops[id]) { const x = s.stops[id]; return `PASSAGE [${id}] chez ${clientName(s, x.clientId)} [${x.clientId}] le ${x.date} par ${who(x.driverId)}, ${x.status}. Prévu : ${lineText(s, x.planned) || 'simple passage'}${x.promise ? `, promis pour ${x.promise}` : ''}${x.note ? `, note : ${x.note}` : ''}${x.result ? `. Fait à ${hour(x.result.at)}, livré ${lineText(s, x.result.delivered)}, encaissé ${dt(x.result.paid?.amount ?? 0)}` : ''}\n${sheet(s, 'client', x.clientId, now, team)}`; }
  if (kind === 'invoice' && s.invoices[id]) { const i = s.invoices[id]; return `${i.type.toUpperCase()} ${i.number ?? 'brouillon'} [${id}] pour ${clientName(s, i.clientId)}, ${i.date}, échéance ${i.due}, total ${dt(invoiceTotal(i))}, ${i.status}. Lignes : ${i.lines.map((l) => `${qty(l.q)} × ${l.label} à ${D(l.price)} HT`).join(', ')}${i.sent?.length ? `. Envoyée à ${i.sent.at(-1)!.to}` : ''}`; }
  if (kind === 'task' && s.tasks[id]) { const t = s.tasks[id]; return `TÂCHE [${id}] ${t.title}, ${t.kind}, ${t.date ?? 'sans date'} ${t.time ?? ''}, ${who(t.who)}${t.done ? `, faite le ${t.done}` : ''}`; }
  if (kind === 'material' && s.materials[id]) { const m = s.materials[id]; return `MATIÈRE ${m.name} [${id}] : ${qty(m.stock)} ${m.unit}, seuil ${m.low}, ${D(m.price ?? 0)} DT/${m.unit}, fournisseur ${m.supplier ?? '?'}`; }
  if (kind === 'purchase' && s.purchases[id]) { const p = s.purchases[id]; return `ACHAT [${id}] ${p.supplier} ${p.date} ${p.label ?? ''} ${p.lines.map((l) => `${qty(l.q)} ${s.materials[l.m]?.name}`).join(', ')} total ${dt(p.total)}, ${p.paid ? 'payé' : 'à payer'}`; }
  return 'Introuvable';
}

/** Le contexte permanent : la semaine passée, aujourd'hui, la semaine qui vient. */
export function briefing(s: State, u: User, team: User[], now: string, screen: { path?: string; focus?: { kind: string; id: string }[] }): string {
  const names = Object.fromEntries(team.map((x) => [x.id, x.name])), boss = u.role === 'manager', drv = u.role === 'livreur';
  const stopLine = (x: ReturnType<typeof stopsOn>[number]) => `  - [${x.id}] ${clientName(s, x.clientId)}${drv ? '' : ` (${names[x.driverId ?? ''] ?? 'sans livreur'})`} ${x.status}${x.promise ? ` promis ${x.promise}` : ''}${x.special ? ' EXCEPTIONNEL' : ''} : ${x.result ? `livré ${lineText(s, x.result.delivered) || 'rien'} à ${hour(x.result.at)}${x.result.paid ? `, encaissé ${dt(x.result.paid.amount)}` : ''}` : lineText(s, x.planned) || 'passage de tournée'}${x.rest === 'ouvert' ? ' RESTE À DÉCIDER' : ''}${x.note ? ` (${x.note})` : ''}`;
  const out: string[] = [];
  const from = addDays(weekStart(now), -7);
  if (!drv) {
    const all = sales(s), wk = (a: string) => all.filter((x) => x.date >= a && x.date < addDays(a, 7));
    out.push(`SEMAINE PASSÉE (du ${from}) : ventes ${dt0(sum(wk(from), (x) => x.ht))} HT. SEMAINE EN COURS : ${dt0(sum(wk(weekStart(now)), (x) => x.ht))} HT.`);
  }
  out.push('JOUR PAR JOUR :');
  for (let d = from; d < now; d = addDays(d, 1)) {
    const st = stopsOn(s, d), bits = [st.length ? `${st.filter((x) => x.status === 'fait').length}/${st.length} passages faits (${st.map((x) => clientName(s, x.clientId) + (x.status === 'fait' ? '' : ` ${x.status}`)).join(', ')})` : '',
      ...s.batches.filter((b) => b.date === d).map((b) => `fabriqué ${qty(b.q)} ${s.products[b.productId]?.name}`), ...Object.values(s.purchases).filter((p) => p.date === d).map((p) => `achat ${p.supplier || p.label} ${p.lines.map((l) => `${qty(l.q)} ${s.materials[l.m]?.name}`).join(', ')} ${dt(p.total)}`),
      ...Object.values(s.payments).filter((p) => p.date === d && !p.driverId).map((p) => `reçu ${dt(p.amount)} de ${clientName(s, p.clientId)}`)].filter(Boolean);
    if (bits.length) out.push(`- ${longDay(d)} : ${bits.join(' ; ')}`);
  }
  out.push(`AUJOURD'HUI, ${longDay(now)} :`, ...stopsOn(s, now).map(stopLine));
  const ahead = Object.values(s.stops).filter((x) => x.date > now && x.date <= addDays(now, 13) && x.status === 'prevu').sort((a, b) => a.date.localeCompare(b.date) || a.pos - b.pos);
  out.push('À VENIR (deux semaines) :', ...ahead.slice(0, 45).map((x) => `  ${sayDay(x.date, now)} ${x.date}${stopLine(x).slice(3)}`));
  const tasks = Object.values(s.tasks).filter((t) => !t.done || t.done === now).sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9'));
  out.push('TÂCHES :', ...tasks.slice(0, 40).map((t) => `  - [${t.id}] ${t.title} (${t.kind}) ${t.date ?? 'sans date'} ${t.time ?? ''} ${names[t.who ?? ''] ?? ''}${t.done ? ' FAITE' : ''}`));
  if (boss) {
    out.push('QUESTIONS DU JOUR (trous repérés) :', ...questions(s, now, names).slice(0, 10).map((q) => `  - ${q.text}${q.ref ? ` [${q.ref}]` : ''}`));
    out.push('À PRODUIRE sur 7 jours :', supply(s, now, addDays(now, 7)).filter((x) => x.make).map((x) => `${qty(x.make)} ${s.products[x.p]?.name}`).join(', ') || 'rien ne manque');
  }
  for (const d of team.filter((x) => x.role === 'livreur' && (!drv || x.id === u.id))) { const v = vanLines(s, d.id); if (!drv && u.role === 'comptable') break; out.push(`VAN de ${d.name} [${d.id}] : ${v.length ? lineText(s, v) : 'vide'}, espèces en poche ${dt(cashHeld(s, d.id))}`); }
  out.push('PRODUITS (id : nom, prix de base TTC DT' + (drv ? '' : ', stock dépôt') + ') :', Object.values(s.products).filter((p) => !p.archived).map((p) => `${p.id} : ${p.name}, ${D(ttc(p.price, p.tva))}${drv ? '' : `, ${qty(s.stock[p.id] ?? 0)}`}`).join(' | '));
  const acc = drv ? {} : withLate(accounts(s), now);
  const cl = Object.values(s.clients).filter((c) => !c.archived);
  out.push('CLIENTS (id : nom, mode, zone' + (drv ? '' : ', doit') + ') :', cl.slice(0, 260).map((c) => `${c.id} : ${c.name}, ${c.mode}, ${c.area ?? ''}${!c.parent && acc[c.id]?.balance ? `, doit ${dt0(acc[c.id].balance)}${acc[c.id].late ? ` dont retard ${dt0(acc[c.id].late)}` : ''}` : ''}`).join(' | '));
  if (Object.keys(s.materials).length) out.push('MATIÈRES :', Object.values(s.materials).filter((m) => !m.archived).map((m) => `${m.id} : ${qty(m.stock)} ${m.unit}${m.stock <= m.low ? ' BAS' : ''}`).join(' | '));
  const mem = Object.values(s.memory).filter((m) => !m.until || m.until >= now);
  out.push('CE QUE TU AS RETENU :', mem.map((m) => `[${m.id}] ${m.text} (${m.at})`).join(' | ') || 'rien encore');
  out.push('DERNIÈRES ACTIONS (id annulable) :', ...s.log.slice(-18).reverse().map((l) => `  [${l.id}] ${dayOf(l.at) === now ? hour(l.at) : l.at.slice(0, 10)} ${names[l.by] ?? ''}${l.via ? ' via toi' : ''} : ${l.text}`));
  out.push(`ÉCRAN OUVERT : ${screen.path ?? '/'}`);
  for (const f of screen.focus ?? []) out.push('SOUS LES YEUX : ' + sheet(s, f.kind, f.id, now, team));
  return out.join('\n');
}
