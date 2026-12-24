import { useEffect } from 'react';
import { MapPin, Pencil, Phone, Receipt } from 'lucide-react';
import type { Id } from '@/domain/types';
import { clientName, linesTTC, priceFor } from '@/domain/select';
import { lineText, restOf } from '@/domain/actions';
import { addDays, dt, hour, longDay, qty, sayDay, sum, ttc, uid, units } from '@/domain/util';
import { act, setFocus, useMe, useNames, useNow, useS } from '../store';
import { go } from '../router';
import { openForm } from '../forms';
import { Btn, Empty, Head, List, Pill, Row, Section, Thumb } from '../kit';
import { StopEditor } from '../driver/StopEditor';
import { stopTone } from './Jour';
import { Recent } from './Topo';

export const mapUrl = (c: { lat?: number; lng?: number; address?: string; area?: string; name: string }) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(c.lat && c.lng ? `${c.lat},${c.lng}` : `${c.name} ${c.address ?? ''} ${c.area ?? ''} Tunis`)}`;

export default function Passage({ id }: { id: Id }) {
  const s = useS(), now = useNow(), names = useNames(), me = useMe(), x = s.stops[id];
  useEffect(() => { setFocus({ kind: 'stop', id }); return () => setFocus(); }, [id]);
  if (!x) return <><Head title="Passage" onBack="/" /><Empty text="Ce passage n’existe plus." /></>;
  const c = s.clients[x.clientId], [tone, label] = stopTone(x, now);
  if (me.role === 'livreur') return <StopEditor id={id} />;
  const est = sum(x.planned, (l) => l.q * ttc(priceFor(s, x.clientId, l.p), s.products[l.p]?.tva ?? 19)), phone = c?.phone || c?.contacts?.[0]?.phone;
  return <div className="mx-auto max-w-[760px]"><Head onBack="/aujourdhui" title={clientName(s, x.clientId)} sub={<span className="inline-block first-letter:uppercase">{longDay(x.date)}, {names[x.driverId ?? ''] ?? 'sans livreur'}</span>} right={<Pill tone={tone}>{label}</Pill>} />
    <div className="noscroll -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0"><Btn size="sm" tone="line" onClick={() => go(`/clients/${x.clientId}`)}>Fiche client</Btn>{phone && <a href={`tel:${phone.replace(/\s/g, '')}`} className="press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 text-[15px] font-semibold ring-1 ring-inset ring-line"><Phone className="size-4.5" />Appeler</a>}<a href={mapUrl(c)} target="_blank" rel="noreferrer" className="press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 text-[15px] font-semibold ring-1 ring-inset ring-line"><MapPin className="size-4.5" />Itinéraire</a>{x.status === 'prevu' && <Btn size="sm" tone="line" icon={<Pencil className="size-4.5" />} onClick={() => openForm('order', { stopId: id })}>Modifier</Btn>}</div>
    {(x.note || x.promise) && <p className="mb-4 rounded-2xl bg-todobg px-4 py-3 text-[16px]">{x.promise && <b>Promis avant {x.promise}. </b>}{x.note}</p>}
    {x.status === 'prevu' ? <>
      {x.planned.length ? <List>{x.planned.map((l) => <Row key={l.p} j={`product:${l.p}`} left={<Thumb p={s.products[l.p]} />} title={s.products[l.p]?.name} sub={dt(ttc(priceFor(s, x.clientId, l.p), s.products[l.p]?.tva ?? 19)) + ' TTC'} right={<span className="disp num text-[22px]">{qty(l.q)}</span>} />)}<Row title="Total prévu TTC" right={<span className="num font-bold">{dt(est)}</span>} /></List> : <Empty text="Simple passage : le livreur regarde le rayon et complète si besoin." />}
      {x.date <= now && <Section title="C’est fait ? Valide à sa place"><StopEditor id={id} embedded /></Section>}</>
      : x.result ? <>
        <List>{x.result.delivered.map((l) => <Row key={l.p} left={<Thumb p={s.products[l.p]} />} title={s.products[l.p]?.name} sub={(() => { const p = x.planned.find((y) => y.p === l.p); return p && p.q !== l.q ? `${qty(p.q)} prévus` : 'Laissé au client'; })()} right={<span className="disp num text-[22px]">{qty(l.q)}</span>} />)}{x.result.returned.map((l, i) => <Row key={`r${i}`} left={<Thumb p={s.products[l.p]} />} title={s.products[l.p]?.name} sub={l.bad ? 'Repris, abîmé' : 'Repris'} right={<span className="disp num text-[22px] text-warn">−{qty(l.q)}</span>} />)}{!x.result.delivered.length && !x.result.returned.length && <Row title="Rien laissé" />}
          {c.mode === 'depot' && <Row title="Vendu depuis le dernier passage" sub={lineText(s, x.result.sold)} right={<span className="disp num text-[20px]">{qty(units(x.result.sold))}</span>} />}<Row title="À payer" right={<span className="num font-bold">{dt(linesTTC(x.result.sold))}</span>} />{x.result.paid && <Row title="Encaissé sur place" right={<Pill tone="ok">{dt(x.result.paid.amount)}</Pill>} />}</List>
        <p className="mt-3 text-[15px] text-mute">Validé par {names[x.result.by] ?? '?'} à {hour(x.result.at)}{x.result.ahead ? `, avant ${x.result.ahead.join(', ')}` : ''}.{x.result.note && ` « ${x.result.note} »`}</p>
        {x.rest === 'ouvert' && <div className="mt-4 rounded-[22px] bg-warnbg p-4"><p className="font-semibold">Il manque {lineText(s, restOf(x))}.</p><div className="mt-3 flex gap-2"><Btn onClick={() => act('stop.rest', { id, date: addDays(now, 1), newId: uid() })}>Livrer {sayDay(addDays(now, 1), now)}</Btn><Btn tone="white" onClick={() => act('stop.rest', { id, newId: uid() })}>Laisser tomber</Btn></div></div>}
        <div className="mt-4">{x.invoiceId ? <Btn tone="soft" icon={<Receipt className="size-5" />} onClick={() => go(`/argent/${x.invoiceId}`)}>Voir la facture</Btn> : linesTTC(x.result.sold) > 0 && <Btn icon={<Receipt className="size-5" />} onClick={() => { const i = uid(); if (act('invoice.create', { id: i, clientId: x.clientId, stopIds: [id] })) go(`/argent/${i}`); }}>Préparer la facture</Btn>}</div></>
      : <Empty text="Client fermé ce jour-là." />}
    <Section title="Historique"><Recent n={8} refId={id} /></Section></div>;
}
