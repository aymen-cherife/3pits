import { useEffect, useMemo, useState } from 'react';
import { Banknote, CalendarPlus, MapPin, MessageCircle, Pencil, Phone, Plus, Receipt } from 'lucide-react';
import type { Client, Id } from '@/domain/types';
import { accounts, childrenOf, emptyAccount, lastVisits, linesTTC, rootOf, sales, withLate, type Account } from '@/domain/select';
import { lineText } from '@/domain/actions';
import { addDays, diffDays, dt, dt0, match, plural, qty, sayDay, shortDay, sum, ttc, uid, units } from '@/domain/util';
import { act, setFocus, useNow, useS } from '../store';
import { go } from '../router';
import { KINDS, METHODS, openForm } from '../forms';
import { Btn, cx, Empty, Face, Head, IconBtn, List, More, Pill, Row, SearchBox, Section, Tabs, Thumb, useDesktop } from '../kit';
import { mapUrl } from './Passage';
import { stopTone } from './Jour';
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

export default function Clients() {
  const s = useS(), now = useNow(), acc = useAccounts(), due = useDue(), [q, setQ] = useState(''), [v, setV] = useState<View>('tous'), desk = useDesktop();
  const roots = Object.values(s.clients).filter((c) => !c.archived && !c.parent), kids = (c: Client) => childrenOf(s, c.id), over = roots.flatMap((c) => [c, ...kids(c)]).filter((c) => (due.get(c.id)?.over ?? 0) > 0);
  const rows = (v === 'avoir' ? over : roots).filter((c) => (v !== 'doivent' || (acc[c.id]?.balance ?? 0) > 0) && match(q, c.name, c.area, c.phone, ...kids(c).flatMap((k) => [k.name, k.area]), ...c.contacts.map((x) => x.name)))
    .sort((a, b) => v === 'doivent' ? (acc[b.id]?.late ?? 0) - (acc[a.id]?.late ?? 0) || (acc[b.id]?.balance ?? 0) - (acc[a.id]?.balance ?? 0) : v === 'avoir' ? due.get(b.id)!.over - due.get(a.id)!.over : Number(b.kind === 'enseigne') - Number(a.kind === 'enseigne') || a.name.localeCompare(b.name));
  const sub = (c: Client) => { const k = kids(c), d = due.get(c.id); if (k.length) return plural(k.length, 'magasin'); return [c.area, d?.next ? `passage ${sayDay(d.next, now)}` : d?.last ? `vu ${sayDay(d.last, now)}` : 'jamais livré'].filter(Boolean).join(', '); };
  return <><Head big title="Clients" right={<IconBtn label="Nouveau client" className="bg-brand text-white hover:bg-brand2" onClick={() => openForm('client')}><Plus className="size-6" /></IconBtn>} />
    <div className="grid gap-3 lg:grid-cols-[1fr_auto]"><SearchBox value={q} onChange={setQ} placeholder="Nom, quartier ou contact" /><Tabs value={v} onChange={setV} className="lg:h-13 lg:items-center" items={[{ id: 'tous', label: 'Tous' }, { id: 'doivent', label: 'Doivent', n: roots.filter((c) => (acc[c.id]?.late ?? 0) > 0).length }, { id: 'avoir', label: 'À revoir', n: over.length }]} /></div>
    <div className={cx('mt-4', desk && 'grid grid-cols-2 gap-2.5')}>{!rows.length ? <Empty text={q ? 'Personne à ce nom.' : v === 'avoir' ? 'Tout le monde a été vu à temps.' : 'Aucun client ne doit d’argent.'} action={q ? <Btn onClick={() => openForm('client', { values: { name: q } })}>Ajouter « {q} »</Btn> : undefined} /> : desk ? rows.map((c) => <Item key={c.id} c={c} sub={v === 'avoir' ? `${plural(due.get(c.id)!.over, 'jour')} de retard sur son rythme` : sub(c)} a={acc[c.id]} card />) : <List>{rows.map((c) => <Item key={c.id} c={c} sub={v === 'avoir' ? `${plural(due.get(c.id)!.over, 'jour')} de retard sur son rythme` : sub(c)} a={acc[c.id]} />)}</List>}</div></>;
}
const Item = ({ c, sub, a, card }: { c: Client; sub: string; a?: Account; card?: boolean }) => <Row j={`client:${c.id}`} className={card ? 'card' : ''} left={<Face name={c.name} img={c.img} />} title={c.name} sub={sub} right={(a?.balance ?? 0) > 0 ? <span className="block"><span className="num block font-semibold">{dt0(a!.balance)}</span>{a!.late > 0 && <span className="text-[14px] font-semibold text-bad">{a!.lateDays} j de retard</span>}</span> : <More />} onClick={() => go(`/clients/${c.id}`)} />;

export function ClientPage({ id }: { id: Id }) {
  const s = useS(), now = useNow(), acc = useAccounts(), c = s.clients[id], [all, setAll] = useState(false);
  useEffect(() => { setFocus({ kind: 'client', id }); return () => setFocus(); }, [id]);
  const sold = useMemo(() => { const ids = new Set([id, ...childrenOf(s, id).map((k) => k.id)]), m = new Map<Id, { q: number; ht: number }>(), from = addDays(now, -30); let total = 0, before = 0; for (const x of sales(s)) if (ids.has(x.clientId) && x.p) { if (x.date > from) { const e = m.get(x.p) ?? { q: 0, ht: 0 }; e.q += x.q; e.ht += x.ht; m.set(x.p, e); total += x.ht; } else if (x.date > addDays(now, -60)) before += x.ht; } return { total, before, top: [...m].sort((a, b) => b[1].ht - a[1].ht).slice(0, 5) }; }, [s, id, now]);
  if (!c) return <><Head title="Client" onBack="/clients" /><Empty text="Ce client n’existe plus." /></>;
  const kids = childrenOf(s, id), root = rootOf(s, id), a = acc[root] ?? emptyAccount, phone = c.phone || c.contacts[0]?.phone, shelf = Object.entries(s.shelf[id] ?? {}).map(([p, n]) => ({ p, q: n })), ids = [id, ...kids.map((k) => k.id)], stops = Object.values(s.stops).filter((x) => ids.includes(x.clientId) && x.status !== 'annule').sort((x, y) => y.date.localeCompare(x.date)), next = stops.filter((x) => x.status === 'prevu').reverse(), past = stops.filter((x) => x.status !== 'prevu'), unbilled = past.filter((x) => x.status === 'fait' && !x.invoiceId && linesTTC(x.result!.sold) > 0);
  const prices = Object.entries(c.prices), pays = Object.values(s.payments).filter((p) => ids.includes(p.clientId)).sort((x, y) => y.date.localeCompare(x.date)).slice(0, all ? 60 : 4), wa = phone?.replace(/\D/g, '');
  const bill = () => { const i = uid(); if (act('invoice.create', { id: i, clientId: id, stopIds: unbilled.map((x) => x.id) })) go(`/argent/${i}`); };
  const link = 'press inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-white px-3 text-[15.5px] font-semibold hover:bg-tint/50';
  return <div className="mx-auto max-w-[1080px]"><Head onBack="/clients" title={<span className="flex items-center gap-3">{c.name}</span>} sub={[c.parent ? <button key="p" type="button" className="font-semibold text-brand2" onClick={() => go(`/clients/${c.parent}`)}>{s.clients[c.parent].name}</button> : KINDS[c.kind], c.area && ` ${c.area}`, c.mode === 'depot' && ' en dépôt'].filter(Boolean).map((x, i) => <span key={i}>{i ? ',' : ''}{x}</span>)} right={<IconBtn label="Modifier la fiche" className="bg-white" onClick={() => openForm('client', { id })}><Pencil className="size-5" /></IconBtn>} />
    <div className="mb-3 flex flex-wrap gap-2">{phone && <a href={`tel:${phone.replace(/\s/g, '')}`} className={link}><Phone className="size-5 text-brand2" />Appeler</a>}{phone && <a href={`https://wa.me/${wa!.length === 8 ? '216' + wa : wa}`} target="_blank" rel="noreferrer" className={link}><MessageCircle className="size-5 text-brand2" />WhatsApp</a>}<a href={mapUrl(c)} target="_blank" rel="noreferrer" className={link}><MapPin className="size-5 text-brand2" />Y aller</a></div>
    <div className="lg:grid lg:grid-cols-[1.25fr_1fr] lg:items-start lg:gap-7"><div>
      <div className="rounded-[26px] bg-brand p-5 text-white"><div className="flex items-start justify-between gap-3"><div><div className="text-[15px] text-white/75">{a.balance < 0 ? 'On lui doit' : c.parent ? `${s.clients[c.parent].name} doit en tout` : 'Doit'}</div><div className="disp num mt-1 text-[36px] leading-none">{dt(Math.abs(a.balance))}</div>{a.unbilled > 0 && <div className="mt-2 text-[15px] text-white/75">dont {dt(a.unbilled)} pas encore facturés</div>}</div>{a.late > 0 && <Pill tone="bad">{a.lateDays} j de retard</Pill>}</div><div className="mt-5 flex gap-2"><Btn tone="mint" className="flex-1" icon={<CalendarPlus className="size-5" />} onClick={() => openForm('order', kids.length ? { parent: id } : { clientId: id })}>Commande</Btn><Btn className="flex-1 bg-white/14 hover:bg-white/20" icon={<Banknote className="size-5" />} onClick={() => openForm('pay', { clientId: root })}>Encaisser</Btn></div></div>
      {unbilled.length > 0 && <div className="mt-2 flex items-center gap-3 rounded-[22px] bg-tint p-4"><p className="flex-1 text-[16px] font-semibold leading-snug">{plural(unbilled.length, 'livraison')} à facturer, {dt(sum(unbilled, (x) => linesTTC(x.result!.sold)))}</p><Btn size="sm" icon={<Receipt className="size-4.5" />} onClick={bill}>Facturer</Btn></div>}
      {(c.note || c.driverNote) && <div className="mt-2 space-y-1 rounded-[22px] bg-todobg p-4 text-[16px]">{c.note && <p>{c.note}</p>}{c.driverNote && <p className="text-todo">Pour le livreur : {c.driverNote}</p>}</div>}
      {next.length > 0 && <Section title="À venir"><List>{next.slice(0, 5).map((x) => <StopLine key={x.id} x={x} name={kids.length > 0} />)}</List></Section>}
      <Section title="Ce qu’il a pris"><>{past.length ? <List>{past.slice(0, all ? 40 : 5).map((x) => <StopLine key={x.id} x={x} name={kids.length > 0} />)}</List> : <Empty text="Aucune livraison pour l’instant." />}{past.length > 5 && !all && <Btn tone="ghost" size="sm" className="mt-1" onClick={() => setAll(true)}>Tout voir</Btn>}</></Section>
      {(a.items.some((i) => i.left > 0) || pays.length > 0) && <Section title="Son compte"><List>{a.items.filter((i) => i.left > 0 && i.kind === 'facture').map((i) => <Row key={i.id} j={`invoice:${i.id}`} title={i.label} sub={i.due < now ? <span className="font-semibold text-bad">en retard de {diffDays(now, i.due)} j</span> : `à payer avant le ${shortDay(i.due)}`} right={<span className="num font-semibold">{dt(i.left)}</span>} onClick={() => go(`/argent/${i.id}`)} />)}{pays.map((p) => <Row key={p.id} title={METHODS[p.method]} sub={`${shortDay(p.date)}${p.ref ? `, ${p.ref}` : ''}`} right={<span className="num font-semibold text-ok">+ {dt(p.amount)}</span>} />)}</List></Section>}
    </div><div>
      {kids.length > 0 && <Section title={plural(kids.length, 'magasin')} right={<Btn size="sm" tone="ghost" icon={<Plus className="size-4.5" />} onClick={() => openForm('client', { parent: id })}>Ajouter</Btn>} className="max-lg:mt-7"><List>{kids.map((k) => <Row key={k.id} j={`client:${k.id}`} title={k.name} sub={k.area} right={<More />} onClick={() => go(`/clients/${k.id}`)} />)}</List></Section>}
      {shelf.length > 0 && <Section title="Dans son rayon, à nous" right={<span className="num text-[15px] text-mute">{dt0(sum(shelf, (l) => l.q * ttc(s.clients[id].prices[l.p] ?? s.products[l.p]?.price ?? 0, s.products[l.p]?.tva ?? 19)))}</span>}><List>{shelf.map((l) => <Row key={l.p} j={`product:${l.p}`} left={<Thumb p={s.products[l.p]} size={42} />} title={s.products[l.p]?.name} right={<span className="disp num text-[20px]">{qty(l.q)}</span>} />)}</List></Section>}
      {sold.top.length > 0 && <Section title="Sur 30 jours" right={<span className="num text-[15px] text-mute">{dt0(sold.total)} HT{sold.before > 0 && <span className={cx('ml-2 font-semibold', sold.total >= sold.before ? 'text-ok' : 'text-warn')}>{sold.total >= sold.before ? '+' : ''}{Math.round((sold.total / sold.before - 1) * 100)} %</span>}</span>}><List>{sold.top.map(([p, x]) => <Row key={p} j={`product:${p}`} left={<Thumb p={s.products[p]} size={42} />} title={s.products[p]?.name} sub={`${qty(x.q)} vendus`} right={<span className="num">{dt0(x.ht)}</span>} onClick={() => go(`/stock/${p}`)} />)}</List></Section>}
      <Section title="Ses prix" right={<Btn size="sm" tone="ghost" onClick={() => openForm('price', { clientId: id })}>{prices.length ? 'Modifier' : 'Négocier'}</Btn>}>{prices.length ? <List>{prices.slice(0, all ? 99 : 6).map(([p, m]) => <Row key={p} title={s.products[p]?.name} sub={<span className="num">normal {dt(s.products[p]?.price ?? 0)}</span>} right={<span className="num font-semibold">{dt(m)}<span className="block text-[13.5px] font-normal text-mute">hors taxe</span></span>} />)}</List> : <p className="text-[16px] text-mute">{c.parent && Object.keys(s.clients[c.parent].prices).length ? `Il suit les prix négociés avec ${s.clients[c.parent].name}.` : 'Il paie le prix normal.'}</p>}</Section>
      {c.contacts.length > 0 && <Section title="Contacts"><List>{c.contacts.map((x) => <Row key={x.name} left={<Face name={x.name} size={40} />} title={x.name} sub={x.role} right={x.phone ? <a href={`tel:${x.phone.replace(/\s/g, '')}`} className="font-semibold text-brand2">{x.phone}</a> : undefined} />)}</List></Section>}
      <Section title="Historique"><Recent n={5} refId={id} /></Section>
      <Btn tone="ghost" className="mt-5 text-mute" onClick={() => { if (act('client.archive', { id, archived: !c.archived })) go('/clients'); }}>{c.archived ? 'Réactiver' : 'Archiver ce client'}</Btn>
    </div></div></div>;
}
function StopLine({ x, name }: { x: ReturnType<typeof lastVisits>[number]; name?: boolean }) {
  const s = useS(), now = useNow(), [tone, label] = stopTone(x, now), d = sayDay(x.date, now), t = x.result ? linesTTC(x.result.sold) : 0;
  return <Row j={`stop:${x.id}`} title={name ? s.clients[x.clientId]?.name : d[0].toUpperCase() + d.slice(1)} sub={[name && sayDay(x.date, now), x.result ? (units(x.result.delivered) ? lineText(s, x.result.delivered) : 'Rien laissé') : x.planned.length ? lineText(s, x.planned) : 'Passage'].filter(Boolean).join(', ')} right={x.result ? <span className="num font-semibold">{t ? dt(t) : ''}</span> : <Pill tone={tone}>{label}</Pill>} onClick={() => go(`/passage/${x.id}`)} />;
}
