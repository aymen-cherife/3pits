import { useEffect, useMemo, useState } from 'react';
import { Banknote, BellPlus, CalendarPlus, MapPin, MessageCircle, Pencil, Phone, Plus, Receipt } from 'lucide-react';
import type { Client, Id } from '@/domain/types';
import { accounts, childrenOf, emptyAccount, lastVisits, linesTTC, rootOf, sales, withLate, type Account } from '@/domain/select';
import { lineText } from '@/domain/actions';
import { addDays, diffDays, dt, dt0, match, plural, qty, sayDay, shortDay, sum, ttc, uid, units } from '@/domain/util';
import { act, setFocus, useNow, useS } from '../store';
import { go } from '../router';
import { KINDS, METHODS, openForm } from '../forms';
import { Btn, cx, Empty, Face, Head, IconBtn, List, More, Pill, Row, SearchBox, Section, Tabs, Thumb, useDesktop } from '../kit';
import { Bar, Edit, Table, useStickyQuery, type Col } from '../pieces';
import { mapUrl } from './Passage';
import { stopTone } from '../bits';
import { Recent } from './Topo';

export const useAccounts = () => { const s = useS(), now = useNow(); return useMemo(() => withLate(accounts(s), now), [s, now]); };
type View = 'tous' | 'doivent' | 'avoir';

/** Clients qu'on n'a pas vus depuis plus longtemps que leur rythme habituel. */
function useDue() {
  const s = useS(), now = useNow();
  return useMemo(() => {
    const out = new Map<Id, { last?: string; next?: string; over: number }>();
    for (const c of Object.values(s.clients)) if (!c.archived && c.kind !== 'enseigne') { const last = lastVisits(s, c.id, 1)[0]?.date, next = Object.values(s.stops).filter((x) => x.clientId === c.id && x.status === 'prevu' && x.date >= now).map((x) => x.date).sort()[0]; out.set(c.id, { last, next, over: c.every && last && !next ? diffDays(now, last) - c.every : 0 }); }
    return out;
  }, [s, now]);
}

/** Une ligne par lieu de vente, rangées par enseigne. Quartier, téléphone et rythme se modifient dans la cellule. */
export default function Clients({ on, narrow }: { on?: Id; narrow?: boolean }) {
  const rq = useStickyQuery('/clients'), v = (rq.get('vue') as View) ?? 'tous', setV = (x: View) => go(x === 'tous' ? '/clients' : `/clients?vue=${x}`, true), s = useS(), now = useNow(), acc = useAccounts(), due = useDue(), [q, setQ] = useState(''), desk = useDesktop();
  const every = Object.values(s.clients).filter((c) => !c.archived), roots = every.filter((c) => !c.parent), kids = (c: Client) => childrenOf(s, c.id), over = every.filter((c) => (due.get(c.id)?.over ?? 0) > 0);
  const hit = (c: Client) => match(q, c.name, c.area, c.phone, ...c.contacts.map((x) => x.name)), byName = (a: Client, b: Client) => Number(b.kind === 'enseigne') - Number(a.kind === 'enseigne') || a.name.localeCompare(b.name);
  const tabs = <Tabs value={v} onChange={setV} items={[{ id: 'tous', label: 'Tous' }, { id: 'doivent', label: 'Doivent', n: roots.filter((c) => (acc[c.id]?.late ?? 0) > 0).length }, { id: 'avoir', label: 'À revoir', n: over.length }]} />, none = <Empty text={q ? 'Personne à ce nom.' : v === 'avoir' ? 'Tout le monde a été vu à temps.' : 'Aucun client ne doit d’argent.'} action={q ? <Btn onClick={() => openForm('client', { values: { name: q } })}>Ajouter « {q} »</Btn> : undefined} />;
  const debt = (a: Client, b: Client) => (acc[b.id]?.late ?? 0) - (acc[a.id]?.late ?? 0) || (acc[b.id]?.balance ?? 0) - (acc[a.id]?.balance ?? 0), late = (a: Client, b: Client) => due.get(b.id)!.over - due.get(a.id)!.over;
  if (desk) {
    const rows = (v === 'avoir' ? [...over].sort(late) : v === 'doivent' ? roots.filter((c) => (acc[c.id]?.balance ?? 0) > 0).sort(debt) : [...every].sort(byName)).filter(hit), save = (id: Id, x: object) => act('client.save', { id, ...x });
    const day = (d?: string) => (d ? sayDay(d, now) : <span className="text-faint">–</span>);
    const cols: Col<Client>[] = [
      { id: 'nom', h: 'Client', w: 'minmax(190px,2fr)', sort: (c) => c.name, cell: (c) => <span className="flex items-center gap-2.5"><Face name={c.name} img={c.img} size={24} /><span className={cx('truncate', c.kind === 'enseigne' ? 'font-semibold' : 'font-medium')}>{c.name}</span>{c.kind === 'enseigne' && <span className="shrink-0 text-[0.75rem] text-mute">paie pour tous</span>}</span> },
      { id: 'quartier', h: 'Quartier', w: 'minmax(110px,1fr)', wide: true, sort: (c) => c.area ?? '~', cell: (c) => <Edit label={`Quartier de ${c.name}`} value={c.area} onSave={(area) => save(c.id, { area })} /> },
      { id: 'tel', h: 'Téléphone', w: '120px', wide: true, cell: (c) => <Edit label={`Téléphone de ${c.name}`} value={c.phone} onSave={(phone) => save(c.id, { phone })} className="num" /> },
      { id: 'vu', h: 'Vu', w: '128px', sort: (c) => due.get(c.id)?.last ?? '', cell: (c) => <span className="text-mute">{c.kind === 'enseigne' ? '' : day(due.get(c.id)?.last)}</span> },
      { id: 'prochain', h: 'Prochain', w: '124px', wide: true, sort: (c) => due.get(c.id)?.next ?? '9', cell: (c) => { const d = due.get(c.id); return c.kind === 'enseigne' ? '' : d?.next ? day(d.next) : d && d.over > 0 ? <button type="button" onClick={(e) => { e.stopPropagation(); openForm('order', { clientId: c.id }); }} className="text-warn hover:underline">{d.over} j de retard</button> : day(); } },
      { id: 'rythme', h: 'Tous les', w: '84px', right: true, wide: true, sort: (c) => c.every ?? 999, cell: (c) => c.kind === 'enseigne' ? '' : <Edit num blank label={`Rythme de ${c.name}, en jours`} value={c.every} show={c.every ? `${c.every} j` : undefined} onSave={(x) => save(c.id, { every: Math.round(Number(x)) || null })} /> },
      { id: 'doit', h: 'Doit', w: '104px', right: true, sort: (c) => acc[c.id]?.balance ?? 0, cell: (c) => { const a = acc[c.id]; return (a?.balance ?? 0) > 0 ? <span className={cx('font-medium', a!.late > 0 && 'text-bad')}>{dt0(a!.balance)}</span> : ''; } },
      { id: 'retard', h: 'Retard', w: '72px', right: true, sort: (c) => acc[c.id]?.lateDays ?? 0, cell: (c) => { const a = acc[c.id]; return a?.late ? <span className="text-bad">{a.lateDays} j</span> : ''; } },
    ];
    return <><Bar title="Clients" right={<><div className="w-56"><SearchBox value={q} onChange={setQ} placeholder="Nom, quartier ou contact" /></div><Btn size="sm" icon={<Plus />} onClick={() => openForm('client')}>Client</Btn></>}>{tabs}</Bar>
      <Table name="Clients" cols={cols} rows={rows} id={(c) => c.id} on={on} narrow={narrow} j={(c) => `client:${c.id}`} onOpen={(c) => go(`/clients/${c.id}`)} group={v === 'tous' ? (c) => (c.kind === 'enseigne' ? c.name : c.parent ? s.clients[c.parent].name : c.kind === 'pro' ? 'Entreprises et hôtels' : 'Petits commerces') : undefined} empty={none} /></>;
  }
  const rows = (v === 'avoir' ? over : roots).filter((c) => (v !== 'doivent' || (acc[c.id]?.balance ?? 0) > 0) && (hit(c) || kids(c).some(hit))).sort(v === 'doivent' ? debt : v === 'avoir' ? late : byName);
  const sub = (c: Client) => { const k = kids(c), d = due.get(c.id); if (v === 'avoir') return `${plural(d!.over, 'jour')} de retard sur son rythme`; if (k.length) return plural(k.length, 'magasin'); return [c.area, d?.next ? `passage ${sayDay(d.next, now)}` : d?.last ? `vu ${sayDay(d.last, now)}` : 'jamais livré'].filter(Boolean).join(', '); };
  return <><Head title="Clients" right={<IconBtn label="Nouveau client" className="text-brand2" onClick={() => openForm('client')}><Plus className="!size-5.5" /></IconBtn>} /><div className="space-y-2.5"><SearchBox value={q} onChange={setQ} placeholder="Nom, quartier ou contact" />{tabs}</div><div className="mt-3">{rows.length ? <List>{rows.map((c) => <Item key={c.id} c={c} sub={sub(c)} a={acc[c.id]} />)}</List> : none}</div></>;
}
const Item = ({ c, sub, a }: { c: Client; sub: string; a?: Account }) => <Row j={`client:${c.id}`} left={<Face name={c.name} img={c.img} />} title={c.name} sub={sub} right={(a?.balance ?? 0) > 0 ? <span className="block"><span className="num block font-semibold">{dt0(a!.balance)}</span>{a!.late > 0 && <span className="text-[0.8125rem] font-semibold text-bad">{a!.lateDays} j de retard</span>}</span> : <More />} onClick={() => go(`/clients/${c.id}`)} />;

export function ClientPage({ id }: { id: Id }) {
  const s = useS(), now = useNow(), acc = useAccounts(), c = s.clients[id], [all, setAll] = useState(false);
  useEffect(() => { setFocus({ kind: 'client', id }); return () => setFocus(); }, [id]);
  const sold = useMemo(() => { const ids = new Set([id, ...childrenOf(s, id).map((k) => k.id)]), m = new Map<Id, { q: number; ht: number }>(), from = addDays(now, -30); let total = 0, before = 0; for (const x of sales(s)) if (ids.has(x.clientId) && x.p) { if (x.date > from) { const e = m.get(x.p) ?? { q: 0, ht: 0 }; e.q += x.q; e.ht += x.ht; m.set(x.p, e); total += x.ht; } else if (x.date > addDays(now, -60)) before += x.ht; } return { total, before, top: [...m].sort((a, b) => b[1].ht - a[1].ht).slice(0, 5) }; }, [s, id, now]);
  if (!c) return <><Head title="Client" onBack="/clients" /><Empty text="Ce client n’existe plus." /></>;
  const kids = childrenOf(s, id), root = rootOf(s, id), a = acc[root] ?? emptyAccount, phone = c.phone || c.contacts[0]?.phone, shelf = Object.entries(s.shelf[id] ?? {}).map(([p, n]) => ({ p, q: n })), ids = [id, ...kids.map((k) => k.id)], stops = Object.values(s.stops).filter((x) => ids.includes(x.clientId) && x.status !== 'annule').sort((x, y) => y.date.localeCompare(x.date)), next = stops.filter((x) => x.status === 'prevu').reverse(), past = stops.filter((x) => x.status !== 'prevu'), unbilled = past.filter((x) => x.status === 'fait' && !x.invoiceId && linesTTC(x.result!.sold) > 0);
  const prices = Object.entries(c.prices), pays = Object.values(s.payments).filter((p) => ids.includes(p.clientId)).sort((x, y) => y.date.localeCompare(x.date)).slice(0, all ? 60 : 4), wa = phone?.replace(/\D/g, '');
  const bill = () => { const i = uid(); if (act('invoice.create', { id: i, clientId: id, stopIds: unbilled.map((x) => x.id) })) go(`/argent/${i}`); };
  const link = 'press grid size-10 place-items-center rounded-lg text-brand2 hover:bg-soft lg:size-8 [&>svg]:size-4.5';
  return <><Head onBack="/clients" title={c.name} sub={[c.parent ? <button key="p" type="button" className="font-medium text-brand2" onClick={() => go(`/clients/${c.parent}`)}>{s.clients[c.parent].name}</button> : KINDS[c.kind], c.area && ` ${c.area}`, c.mode === 'depot' && ' en dépôt'].filter(Boolean).map((x, i) => <span key={i}>{i ? ',' : ''}{x}</span>)} right={<IconBtn label="Modifier la fiche" onClick={() => openForm('client', { id })}><Pencil /></IconBtn>} />
      <div className="card p-4 ring-1 ring-line/70"><div className="flex items-start justify-between gap-3"><div><div className="text-[0.8125rem] text-mute">{a.balance < 0 ? 'On lui doit' : c.parent ? `${s.clients[c.parent].name} doit en tout` : 'Doit'}</div><div className="disp num text-[1.5rem] leading-tight">{dt(Math.abs(a.balance))}</div>{a.unbilled > 0 && <div className="text-[0.8125rem] text-mute">dont {dt(a.unbilled)} pas encore facturés</div>}</div>{a.late > 0 && <Pill tone="bad">{a.lateDays} j de retard</Pill>}</div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5"><Btn icon={<CalendarPlus />} onClick={() => openForm('order', kids.length ? { parent: id } : { clientId: id })}>Livraison</Btn><Btn tone="soft" icon={<Banknote />} onClick={() => openForm('pay', { clientId: root })}>Il a payé</Btn><Btn tone="soft" icon={<BellPlus />} onClick={() => openForm('task', { kind: 'appel', clientId: id, values: { title: `Appeler ${c.name}` } })}>Rappel</Btn><span className="flex-1" />{phone && <a href={`tel:${phone.replace(/\s/g, '')}`} aria-label={`Appeler ${phone}`} title={phone} className={link}><Phone /></a>}{phone && <a href={`https://wa.me/${wa!.length === 8 ? '216' + wa : wa}`} target="_blank" rel="noreferrer" aria-label="WhatsApp" title="WhatsApp" className={link}><MessageCircle /></a>}<a href={mapUrl(c)} target="_blank" rel="noreferrer" aria-label="Itinéraire" title="Itinéraire" className={link}><MapPin /></a></div></div>
      {unbilled.length > 0 && <div className="mt-2 flex items-center gap-3 rounded-xl bg-tint py-2 pl-4 pr-2"><p className="flex-1 text-[0.875rem]">{plural(unbilled.length, 'livraison')} à facturer, {dt(sum(unbilled, (x) => linesTTC(x.result!.sold)))}</p><Btn size="sm" icon={<Receipt />} onClick={bill}>Facturer</Btn></div>}
      {(c.note || c.driverNote) && <div className="mt-2 space-y-1 rounded-xl bg-todobg px-4 py-2.5 text-[0.875rem]">{c.note && <p>{c.note}</p>}{c.driverNote && <p className="text-todo">Pour le livreur : {c.driverNote}</p>}</div>}
      {next.length > 0 && <Section title="À venir"><List>{next.slice(0, 5).map((x) => <StopLine key={x.id} x={x} name={kids.length > 0} />)}</List></Section>}
      <Section title="Ce qu’il a pris"><>{past.length ? <List>{past.slice(0, all ? 40 : 5).map((x) => <StopLine key={x.id} x={x} name={kids.length > 0} />)}</List> : <Empty text="Aucune livraison pour l’instant." />}{past.length > 5 && !all && <Btn tone="ghost" size="sm" className="mt-1" onClick={() => setAll(true)}>Tout voir</Btn>}</></Section>
      {(a.items.some((i) => i.left > 0) || pays.length > 0) && <Section title="Son compte"><List>{a.items.filter((i) => i.left > 0 && i.kind === 'facture').map((i) => <Row key={i.id} j={`invoice:${i.id}`} title={i.label} sub={i.due < now ? <span className="font-semibold text-bad">en retard de {diffDays(now, i.due)} j</span> : `à payer avant le ${shortDay(i.due)}`} right={<span className="num font-semibold">{dt(i.left)}</span>} onClick={() => go(`/argent/${i.id}`)} />)}{pays.map((p) => <Row key={p.id} title={METHODS[p.method]} sub={`${shortDay(p.date)}${p.ref ? `, ${p.ref}` : ''}`} right={<span className="num font-semibold text-ok">+ {dt(p.amount)}</span>} />)}</List></Section>}
      {kids.length > 0 && <Section title={plural(kids.length, 'magasin')} right={<Btn size="sm" tone="ghost" icon={<Plus className="size-4.5" />} onClick={() => openForm('client', { parent: id })}>Ajouter</Btn>}><List>{kids.map((k) => <Row key={k.id} j={`client:${k.id}`} title={k.name} sub={k.area} right={<More />} onClick={() => go(`/clients/${k.id}`)} />)}</List></Section>}
      {shelf.length > 0 && <Section title="Dans son rayon, à nous" right={<span className="num text-[0.875rem] text-mute">{dt0(sum(shelf, (l) => l.q * ttc(s.clients[id].prices[l.p] ?? s.products[l.p]?.price ?? 0, s.products[l.p]?.tva ?? 19)))}</span>}><List>{shelf.map((l) => <Row key={l.p} j={`product:${l.p}`} left={<Thumb p={s.products[l.p]} size={32} />} title={s.products[l.p]?.name} right={<span className="disp num text-[1.0625rem]">{qty(l.q)}</span>} />)}</List></Section>}
      {sold.top.length > 0 && <Section title="Sur 30 jours" right={<span className="num text-[0.875rem] text-mute">{dt0(sold.total)} HT{sold.before > 0 && <span className={cx('ml-2 font-semibold', sold.total >= sold.before ? 'text-ok' : 'text-warn')}>{sold.total >= sold.before ? '+' : ''}{Math.round((sold.total / sold.before - 1) * 100)} %</span>}</span>}><List>{sold.top.map(([p, x]) => <Row key={p} j={`product:${p}`} left={<Thumb p={s.products[p]} size={32} />} title={s.products[p]?.name} sub={`${qty(x.q)} vendus`} right={<span className="num">{dt0(x.ht)}</span>} onClick={() => go(`/stock/${p}`)} />)}</List></Section>}
      <Section title="Ses prix" right={<Btn size="sm" tone="ghost" onClick={() => openForm('price', { clientId: id })}>{prices.length ? 'Modifier' : 'Négocier'}</Btn>}>{prices.length ? <List>{prices.slice(0, all ? 99 : 6).map(([p, m]) => <Row key={p} title={s.products[p]?.name} sub={<span className="num">normal {dt(s.products[p]?.price ?? 0)}</span>} right={<span className="num font-semibold">{dt(m)}<span className="block text-[0.75rem] font-normal text-mute">hors taxe</span></span>} />)}</List> : <p className="text-[0.9375rem] text-mute">{c.parent && Object.keys(s.clients[c.parent].prices).length ? `Il suit les prix négociés avec ${s.clients[c.parent].name}.` : 'Il paie le prix normal.'}</p>}</Section>
      {c.contacts.length > 0 && <Section title="Contacts"><List>{c.contacts.map((x) => <Row key={x.name} left={<Face name={x.name} size={30} />} title={x.name} sub={x.role} right={x.phone ? <a href={`tel:${x.phone.replace(/\s/g, '')}`} className="font-semibold text-brand2">{x.phone}</a> : undefined} />)}</List></Section>}
      <Section title="Historique"><Recent n={5} refId={id} /></Section>
      <Btn tone="ghost" className="mt-5 text-mute" onClick={() => { if (act('client.archive', { id, archived: !c.archived })) go('/clients'); }}>{c.archived ? 'Réactiver' : 'Archiver ce client'}</Btn>
    </>;
}
function StopLine({ x, name }: { x: ReturnType<typeof lastVisits>[number]; name?: boolean }) {
  const s = useS(), now = useNow(), [tone, label] = stopTone(x, now), d = sayDay(x.date, now), t = x.result ? linesTTC(x.result.sold) : 0;
  return <Row j={`stop:${x.id}`} title={name ? s.clients[x.clientId]?.name : d[0].toUpperCase() + d.slice(1)} sub={[name && sayDay(x.date, now), x.result ? (units(x.result.delivered) ? lineText(s, x.result.delivered) : 'Rien laissé') : x.planned.length ? lineText(s, x.planned) : 'Passage'].filter(Boolean).join(', ')} right={x.result ? <span className="num font-semibold">{t ? dt(t) : ''}</span> : <Pill tone={tone}>{label}</Pill>} onClick={() => go(`/passage/${x.id}`)} />;
}
