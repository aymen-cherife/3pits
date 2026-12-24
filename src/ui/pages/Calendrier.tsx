import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, GripVertical, Map as MapIcon, Plus, Printer } from 'lucide-react';
import type { Day, Id, Line, State, Stop, Task } from '@/domain/types';
import { clientName, expectedOrders, linesTTC, plannedUnits, roadOf, shortages, stopsOn, stopWorth, supply, timeline, toTime } from '@/domain/select';
import { lineText, restOf } from '@/domain/actions';
import { addDays, addMonths, diffDays, dt, dt0, hour, monthName, monthOf, norm, plural, qty, sayDay, shortDay, sum, uid, units, wd, weekday, weekStart } from '@/domain/util';
import { act, toast, useDrivers, useMe, useNames, useNow, useS } from '../store';
import { go } from '../router';
import { boxStep, DayPick, openForm, usualFor } from '../forms';
import { grab, useDrag, type Drop, type Item } from '../drag';
import { Btn, ClientPicker, cx, Group, IconBtn, Input, Lines, List, Sheet, Tabs, Thumb, useDesktop } from '../kit';
import { Popover, useStickyQuery } from '../pieces';
import { stopTone, TaskRow, TI, Tick } from '../bits';
import { print } from '../Paper';
import { RoadSheet } from './Feuilles';
import Carte from './Carte';
import Fournir from './Fournir';

type V = 'jour' | 'semaine' | 'mois' | 'fournir';
const TASK = { tache: 'bg-soft text-ink', appel: 'bg-todobg text-[#184a94]', recup: 'bg-[#fbf0e2] text-[#7c420a]', production: 'bg-[#efebfb] text-[#47318f]' };

/** Un jour de travail : les tournées dans l'ordre où elles se font, les tâches, et ce qui va manquer. */
interface DayPlan { d: Day; rounds: { drv?: Id; road: Stop[]; at: Map<Id, number> }[]; stops: Stop[]; tasks: Task[]; done: number; units: number; worth: number; miss: Line[] }
function usePlans(days: Day[]) {
  const s = useS(), now = useNow(), key = days.join();
  return useMemo(() => {
    const last = days.at(-1)!, miss = last >= now ? shortages(s, now, last) : new Map<Day, Line[]>();
    return new Map(days.map((d): [Day, DayPlan] => {
      const stops = stopsOn(s, d), ids = [...new Set(stops.map((x) => x.driverId))], tasks = Object.values(s.tasks).filter((t) => (t.done ?? t.date) === d).sort((a, b) => Number(!!a.done) - Number(!!b.done) || (a.time ?? '99').localeCompare(b.time ?? '99'));
      return [d, { d, stops, tasks, rounds: ids.map((drv) => { const xs = stops.filter((x) => x.driverId === drv); return { drv, road: roadOf(xs), at: timeline(xs) }; }), done: stops.filter((x) => x.status !== 'prevu').length, units: sum(stops, (x) => (x.result ? units(x.result.delivered) : plannedUnits(x))), worth: sum(stops, (x) => stopWorth(s, x)), miss: miss.get(d) ?? [] }];
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, now, key]);
}

/** « Pot Goldy » dans la famille « Pots » se lit « Goldy » : sur une carte, chaque mot compte. */
const short = (s: State, p: Id) => { const x = s.products[p]; if (!x) return '?'; const [a, ...r] = x.name.split(' '); return r.length && norm(x.cat).startsWith(norm(a)) ? r.join(' ') : x.name; };
const brief = (s: State, ls: Line[]) => ls.map((l) => `${qty(l.q)} ${short(s, l.p)}`).join(', ');
/** La seule chose à savoir de plus sur un arrêt, s'il y en a une. */
function flag(s: State, x: Stop, now: Day): [string, string] | undefined {
  if (x.rest === 'ouvert') return ['text-warn', `Reste ${brief(s, restOf(x))}`];
  if (x.status === 'ferme') return ['text-warn', 'C’était fermé'];
  if (x.status === 'prevu' && x.date < now) return ['text-bad', 'Fait ou pas ?'];
  if (x.result?.ahead) return ['text-todo', `Fait avant ${x.result.ahead[0]}`];
  if (x.status === 'prevu' && x.promise) return [stopTone(x, now)[0] === 'bad' ? 'text-bad' : 'text-ink', `Promis avant ${x.promise}`];
}

/** Une seule règle pour tous les lâchers, quelle que soit la vue. */
function useDrop() {
  const s = useS(), now = useNow(), drivers = useDrivers(), ref = useRef({ s, now, drivers }); ref.current = { s, now, drivers };
  return useRef((i: Item, d: Drop) => {
    const { s, now, drivers } = ref.current;
    if (d.day && d.day < now) return void toast('Ce jour est déjà passé', 'bad');
    if (i.kind === 'task') { if (s.tasks[i.id].date !== (d.day ?? undefined)) act('task.save', { id: i.id, date: d.day, ...(d.day ? {} : { time: null }) }); return; }
    if (!d.day) return;
    const day = d.day, x = i.kind === 'stop' ? s.stops[i.id] : undefined, front = d.before ? s.stops[d.before] : undefined, drv = front?.driverId ?? x?.driverId ?? drivers[0]?.id, id = x?.id ?? uid();
    const road = roadOf(stopsOn(s, day).filter((y) => y.driverId === drv)), was = road.map((y) => y.id), ids = was.filter((y) => y !== id), k = front ? Math.max(ids.indexOf(front.id), road.filter((y) => y.status !== 'prevu').length) : ids.length; ids.splice(k, 0, id);
    const order = { type: 'route.order', payload: { date: day, driverId: drv, ids } }, name = clientName(s, x?.clientId ?? i.id);
    if (x && x.date === day && x.driverId === drv) { if (d.before === undefined || ids.join() === was.join()) return; act('route.order', order.payload, { text: `${name} passe en ${k + 1}${k ? 'e' : 're'} place` }); return; }
    const e = x ? undefined : expectedOrders(s, now).find((y) => y.clientId === i.id);
    const put = x ? { type: 'stop.update', payload: { id, date: day, driverId: drv } } : { type: 'stop.plan', payload: { id, clientId: i.id, date: day, driverId: drv, lines: s.clients[i.id].mode === 'commande' ? e?.lines ?? [] : [] } };
    act('batch', { label: `${name}, ${sayDay(day, now)}`, actions: front && drv ? [put, order] : [put] });
  }).current;
}

type Open = { kind: 'stop'; id: Id; at: DOMRect } | { kind: 'task'; id: Id; at: DOMRect } | { kind: 'new'; day: Day; at: DOMRect };
interface Act { open: (o: Open) => void; drop: (i: Item, d: Drop) => void; desk: boolean }
const handle = (kind: 'stop' | 'task', id: Id, label: string, free: boolean, a: Act) => ({
  'data-j': `${kind}:${id}`, onPointerDown: (p: React.PointerEvent) => { p.stopPropagation(); if (free) grab(p, { kind, id, label }, a.drop); },
  onClick: (c: React.MouseEvent) => { c.stopPropagation(); if (kind === 'task' && !a.desk) openForm('task', { id }); else a.open({ kind, id, at: c.currentTarget.getBoundingClientRect() }); },
});

/**
 * Un arrêt. `mini` : colonne de la semaine. `road` : la tournée du jour, avec tout ce qu'on dépose.
 * `row` : semaine sur téléphone.
 */
function StopCard({ x, n, at, a, look }: { x: Stop; n: number; at?: number; a: Act; look: 'mini' | 'road' | 'row' }) {
  const s = useS(), now = useNow(), moving = useDrag((d) => d.item?.id === x.id), name = clientName(s, x.clientId), did = x.status !== 'prevu', f = flag(s, x, now), ls = x.result?.delivered ?? x.planned, c = s.clients[x.clientId], shelf = units(Object.entries(s.shelf[x.clientId] ?? {}).map(([p, q]) => ({ p, q }))), free = x.status === 'prevu';
  const what = did ? (x.result && linesTTC(x.result.sold) ? dt(linesTTC(x.result.sold)) : x.result ? 'Rien vendu' : '') : ls.length ? brief(s, ls) : `Passage${shelf ? `, ${qty(shelf)} en rayon` : ''}`;
  const dot = did ? <span className="grid size-[1.125rem] shrink-0 place-items-center rounded-full bg-[#c9d5cf] text-white"><Check className="size-3" strokeWidth={3.5} /></span> : <span className="num grid size-[1.125rem] shrink-0 place-items-center rounded-full bg-brand2 text-[0.6875rem] font-bold text-white">{n}</span>;
  const p = handle('stop', x.id, name, free, a), base = cx('block w-full select-none text-left transition-shadow', free && 'cursor-grab', moving && 'opacity-30');
  if (look === 'row') return <button type="button" {...p} data-stop={x.id} className={cx(base, 'flex min-h-11 items-center gap-2.5 px-3 py-2')}>{dot}<span className="min-w-0 flex-1"><span className={cx('block truncate text-[0.9375rem] font-medium', did && 'text-mute')}>{name}</span>{f && <span className={cx('block truncate text-[0.8125rem] font-medium', f[0])}>{f[1]}</span>}</span><span className="num shrink-0 text-[0.8125rem] text-mute">{did ? what : ls.length ? `${qty(units(ls))} art.` : 'passage'}</span></button>;
  if (look === 'mini') return <button type="button" {...p} data-stop={x.id} className={cx(base, 'rounded-lg px-2.5 py-2', did ? 'bg-soft/80 text-mute hover:bg-soft' : 'bg-white ring-1 ring-line hover:shadow-md')}><span className="flex items-center gap-1.5">{dot}<span className={cx('min-w-0 flex-1 truncate text-[0.8125rem]', did ? 'font-medium' : 'font-semibold')}>{name}</span></span><span className="num mt-0.5 block truncate text-[0.75rem] text-mute">{what}</span>{f && <span className={cx('mt-0.5 block truncate text-[0.75rem] font-semibold', f[0])}>{f[1]}</span>}</button>;
  return <div data-stop={x.id} className={cx('relative flex gap-2.5 lg:gap-3', moving && 'opacity-30')}><span className={cx('num z-[1] mt-3 grid size-6.5 shrink-0 place-items-center rounded-full text-[0.8125rem] font-bold', did ? 'bg-brand2 text-white' : 'bg-white text-brand2 ring-[1.5px] ring-inset ring-brand2')}>{did ? <Check className="size-3.5" strokeWidth={3.5} /> : n}</span>
    <button type="button" {...p} className={cx(base, 'card min-w-0 flex-1 px-3.5 py-2.5 ring-1', did ? 'ring-line/60' : 'ring-line hover:shadow-md')}><span className="flex items-baseline gap-2"><span className={cx('min-w-0 truncate text-[0.9375rem] font-semibold', did && 'text-mute')}>{name}</span><span className="shrink-0 text-[0.8125rem] text-mute max-sm:hidden">{c?.area}</span><span className="flex-1" /><span className="num shrink-0 text-[0.8125rem] text-mute">{x.result ? `à ${hour(x.result.at)}` : free && at !== undefined && x.date >= now ? `${x.time ? 'à' : 'vers'} ${toTime(at)}` : ''}</span>{free && a.desk && <GripVertical className="size-3.5 shrink-0 self-center text-faint" />}</span>
      {did ? <span className="num mt-0.5 flex justify-between gap-3 text-[0.8125rem] text-mute"><span className="min-w-0 truncate">{ls.length ? brief(s, ls) : 'Rien laissé'}</span><b className="shrink-0 font-semibold text-ink">{what}</b></span> : ls.length ? <span className="mt-1.5 flex flex-wrap gap-1">{ls.map((l) => <span key={l.p} className="num rounded-md bg-bg px-1.5 py-0.5 text-[0.8125rem]"><b className="mr-1 font-semibold">{qty(l.q)}</b>{short(s, l.p)}</span>)}</span> : <span className="mt-0.5 block text-[0.8125rem] text-mute">Passage : il regarde le rayon et complète{shelf ? `, ${qty(shelf)} articles laissés` : ''}</span>}
      {(f || (free && (x.note || c?.driverNote))) && <span className="mt-1.5 block text-[0.8125rem] leading-snug">{f && <b className={cx('mr-2 font-semibold', f[0])}>{f[1]}</b>}{free && <span className="text-mute">{x.note || c?.driverNote}</span>}</span>}</button></div>;
}
function TaskChip({ t, a }: { t: Task; a: Act }) {
  const moving = useDrag((d) => d.item?.id === t.id), I = TI[t.kind];
  return <div className={cx('flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-[0.78rem] leading-tight', t.done ? 'bg-soft/80 text-mute' : TASK[t.kind], moving && 'opacity-30')}><Tick t={t} size={14} /><button type="button" {...handle('task', t.id, t.title, !t.done, a)} className={cx('flex min-w-0 flex-1 cursor-grab select-none items-center gap-1.5 py-1.5 text-left font-medium', t.done && 'line-through decoration-1')}><span className="min-w-0 flex-1">{t.time && <span className="num mr-1 font-semibold">{t.time}</span>}{t.title}</span>{t.kind !== 'tache' && <I className="size-3 shrink-0 opacity-70" />}</button></div>;
}

/** Les tournées d'un jour. On glisse une carte entre deux autres, un trait dit où elle va tomber. */
function Board({ p, a, look, gap = 'space-y-1.5' }: { p: DayPlan; a: Act; look: 'mini' | 'road' | 'row'; gap?: string }) {
  const names = useNames(), over = useDrag((d) => (d.item && d.item.kind !== 'task' && d.over?.day === p.d ? d.over.before : undefined)), Mark = () => <div className={cx('h-[3px] rounded-full bg-brand2', look === 'road' && 'ml-9')} />, many = p.rounds.length > 1;
  return <>{p.rounds.map(({ drv, road, at }) => <div key={drv ?? '-'} className={gap}>{many && look !== 'road' && <p className="px-1 pt-1 text-[0.75rem] font-semibold text-mute">{names[drv ?? ''] ?? 'Sans livreur'}</p>}{look === 'road' && <RoundHead p={p} drv={drv} road={road} />}<div className={cx(gap, look === 'road' && 'relative before:absolute before:bottom-6 before:left-[0.78rem] before:top-6 before:border-l-2 before:border-dashed before:border-line')}>{road.map((x, i) => <motion.div key={x.id} layout="position" transition={{ duration: 0.16 }} className="space-y-1.5">{over === x.id && <Mark />}<StopCard x={x} n={i + 1} at={at.get(x.id)} a={a} look={look} /></motion.div>)}</div></div>)}{over === null && <Mark />}</>;
}
function RoundHead({ p, drv, road }: { p: DayPlan; drv?: Id; road: Stop[] }) {
  const s = useS(), names = useNames(), now = useNow(), r = s.routes[`${p.d}|${drv}`], did = road.filter((x) => x.status !== 'prevu').length, who = names[drv ?? ''], u = sum(road, (x) => (x.result ? units(x.result.delivered) : plannedUnits(x))), w = sum(road, (x) => stopWorth(s, x));
  const load = useMemo(() => supply({ ...s, stops: Object.fromEntries(road.map((x) => [x.id, x])) }, p.d, p.d), [s, road, p.d]);
  return <div className="flex items-baseline gap-2.5 pb-1"><h2 className="disp whitespace-nowrap text-[1.0625rem]">{who ? `Tournée de ${who}` : 'Sans livreur'}</h2><span className="num min-w-0 truncate text-[0.8125rem] text-mute">{plural(road.length, 'arrêt')}{u ? `, ${qty(u)} art.` : ''}<span className="max-sm:hidden">{w ? `, ${dt0(w)}` : ''}</span></span><span className="flex-1" /><span className="shrink-0 whitespace-nowrap text-[0.8125rem] text-mute">{p.d < now ? `${did}/${road.length} faits` : r?.back ? 'rentré' : did ? `${did}/${road.length} faits` : r?.loads.length ? 'van chargé' : p.d === now ? 'pas encore parti' : ''}</span><button type="button" aria-label="Imprimer la feuille de tournée" title="Imprimer la feuille de tournée" onClick={() => print(<RoadSheet s={s} d={p.d} stops={road} load={load} who={who ?? ''} />)} className="press grid size-8 shrink-0 place-items-center self-center rounded-lg text-mute hover:bg-soft max-sm:hidden"><Printer className="size-4" /></button></div>;
}
const Miss = ({ ls }: { ls: Line[] }) => { const s = useS(); if (!ls.length) return null; return <button type="button" onClick={(e) => { e.stopPropagation(); go('/aujourdhui?vue=fournir', true); }} title={lineText(s, ls)} className="flex max-w-full items-center gap-1 text-left text-[0.75rem] font-medium text-warn hover:underline"><AlertTriangle className="size-3 shrink-0" /><span className="truncate">Manque {brief(s, ls.slice(0, 1))}{ls.length > 1 && ` et ${ls.length - 1} autre${ls.length > 2 ? 's' : ''}`}</span></button>; };
const tally = (p: DayPlan, now: Day) => (!p.stops.length ? 'libre' : p.d < now ? `${p.done === p.stops.length ? plural(p.done, 'livré') : `${p.done} sur ${p.stops.length}`}${p.worth ? `, ${dt0(sum(p.stops.filter((x) => x.result), (x) => linesTTC(x.result!.sold)))}` : ''}` : `${p.done ? `${p.done}/` : ''}${plural(p.stops.length, 'arrêt')}${p.units ? `, ${qty(p.units)} art.` : ''}`);

/** La semaine : une colonne par jour, une carte par livraison. */
function Week({ days, plans, a, pick }: { days: Day[]; plans: Map<Day, DayPlan>; a: Act; pick: (d: Day) => void }) {
  const now = useNow(), over = useDrag((d) => (d.item ? d.over?.day : undefined));
  return <div className="grid min-h-0 min-w-0 flex-1 overflow-y-auto border-t border-line" style={{ gridTemplateColumns: days.map((d) => (weekday(d) === 6 && !plans.get(d)!.stops.length && !plans.get(d)!.tasks.length ? 'minmax(0,.5fr)' : 'minmax(0,1fr)')).join(' ') }}>{days.map((d) => { const p = plans.get(d)!; return <div key={d} data-drop={d} data-board="" className={cx('group/day flex min-w-0 flex-col gap-1.5 border-r border-line px-1.5 pb-10', d === now && 'bg-white', over === d && d >= now && 'bg-tint/60')}>
    <button type="button" onClick={() => pick(d)} className={cx('sticky top-0 z-10 -mx-1.5 px-3 pb-1.5 pt-2.5 text-left', d === now ? 'bg-white' : 'bg-bg', 'hover:bg-soft')}><span className="flex items-baseline gap-1.5"><span className={cx('text-[0.9375rem] font-semibold first-letter:uppercase', d < now && 'text-mute')}>{wd(d)} <span className="num">{Number(d.slice(8))}</span></span>{d === now && <span className="truncate text-[0.75rem] font-semibold text-brand2">aujourd’hui</span>}</span><span className="num block truncate text-[0.75rem] text-mute">{tally(p, now)}</span></button>
    {p.miss.length > 0 && <span className="-mt-1 px-1.5"><Miss ls={p.miss} /></span>}<Board p={p} a={a} look="mini" />{p.tasks.length > 0 && <div className="mt-1 space-y-1">{p.tasks.map((t) => <TaskChip key={t.id} t={t} a={a} />)}</div>}
    {d >= now && <button type="button" aria-label={`Ajouter, ${sayDay(d, now)}`} onClick={(e) => a.open({ kind: 'new', day: d, at: e.currentTarget.getBoundingClientRect() })} className={cx('flex h-8 items-center justify-center rounded-lg text-mute hover:bg-white hover:ring-1 hover:ring-line', p.stops.length ? 'opacity-0 focus-visible:opacity-100 group-hover/day:opacity-100' : 'ring-1 ring-inset ring-line/80')}><Plus className="size-4" /></button>}</div>; })}</div>;
}

/** Le bandeau des jours : combien d'arrêts, et on peut y lâcher une carte. */
function Strip({ days, d, plans, pick }: { days: Day[]; d: Day; plans: Map<Day, DayPlan>; pick: (d: Day) => void }) {
  const now = useNow(), over = useDrag((x) => (x.item ? x.over?.day : undefined)), top = Math.max(1, ...days.map((x) => plans.get(x)!.stops.length));
  return <div className="grid grid-cols-7 gap-1 lg:gap-1.5">{days.map((x) => { const p = plans.get(x)!, on = x === d; return <button key={x} type="button" data-drop={x} aria-pressed={on} aria-label={`${shortDay(x)}, ${plural(p.stops.length, 'arrêt')}`} onClick={() => pick(x)} className={cx('press rounded-lg px-1 pb-2 pt-1.5 text-center', on ? 'bg-brand text-white' : 'bg-white ring-1 ring-inset ring-line hover:bg-tint/50', over === x && !on && '!bg-tint ring-2 !ring-brand2')}><span className="flex flex-col items-center justify-center leading-tight lg:flex-row lg:gap-1.5"><span className={cx('text-[0.75rem]', on ? 'text-white/75' : x === now ? 'font-semibold text-brand2' : 'text-mute')}>{wd(x)}</span><b className="num text-[0.9375rem] font-semibold">{Number(x.slice(8))}</b></span><span className="mx-auto mt-1 flex h-1.5 justify-center gap-[2px]">{Array.from({ length: Math.min(8, p.stops.length) }, (_, i) => <span key={i} className={cx('h-1 rounded-full', on ? (i < p.done ? 'bg-white' : 'bg-mint') : i < p.done ? 'bg-[#b7c6bf]' : 'bg-brand2')} style={{ width: `${Math.min(14, 64 / top)}%`, minWidth: 3 }} />)}</span></button>; })}</div>;
}
/** Ce qui doit partir dans le van, face au stock. */
function Load({ p }: { p: DayPlan }) {
  const s = useS(), rows = useMemo(() => supply(s, p.d, p.d).filter((r) => s.products[r.p]), [s, p.d]), miss = new Map(p.miss.map((l) => [l.p, l.q])); if (!rows.length) return null;
  return <div className="card divide-y divide-line ring-1 ring-line/70">{[...rows].sort((a, b) => Number(miss.has(b.p)) - Number(miss.has(a.p)) || b.total - a.total).map((r) => <button key={r.p} type="button" onClick={() => go(`/stock/${r.p}`)} className="flex min-h-9 w-full items-center gap-2.5 px-3 text-left hover:bg-bg max-lg:min-h-11"><Thumb p={s.products[r.p]} size={22} /><span className="min-w-0 flex-1 truncate text-[0.875rem]">{s.products[r.p].name}</span>{miss.has(r.p) && <span className="num text-[0.75rem] font-medium text-warn">manque {qty(miss.get(r.p)!)}</span>}<b className="num w-9 text-right text-[0.875rem] font-semibold">{qty(r.total)}</b></button>)}</div>;
}
const Sub = ({ t, n, right }: { t: string; n?: number; right?: ReactNode }) => <h2 className="flex min-h-7 items-center gap-1.5 pb-1 pt-4 text-[0.8125rem] font-semibold text-mute">{t}{!!n && <span className="num font-normal">{n}</span>}<span className="flex-1" />{right}</h2>;
const Free = ({ d, a }: { d: Day; a: Act }) => { const now = useNow(), over = useDrag((x) => !!x.item && x.item.kind !== 'task' && x.over?.day === d); return <div className={cx('rounded-xl border border-dashed px-4 py-8 text-center text-[0.875rem] text-mute', over ? 'border-brand2 bg-tint' : 'border-line')}>{d < now ? 'Aucune livraison ce jour-là.' : <>Aucune livraison prévue.<div className="mt-2.5"><Btn size="sm" tone="line" icon={<Plus />} onClick={(e) => a.open({ kind: 'new', day: d, at: e.currentTarget.getBoundingClientRect() })}>Livraison</Btn></div></>}</div>; };

function MonthGrid({ d, plans, cells, a, pick, sel }: { d: Day; plans: Map<Day, DayPlan>; cells: Day[]; a: Act; pick: (d: Day) => void; sel?: Day }) {
  const s = useS(), now = useNow(), over = useDrag((x) => (x.item ? x.over?.day : undefined)), rows = cells.length / 7, [h, setH] = useState(120), box = useRef<HTMLDivElement>(null), room = Math.max(1, Math.floor((h - 34) / 21)), peak = Math.max(1, ...cells.map((x) => plans.get(x)!.units));
  useEffect(() => { if (!a.desk || !box.current) return; const o = new ResizeObserver(([e]) => setH(e.contentRect.height / rows)); o.observe(box.current); return () => o.disconnect(); }, [a.desk, rows]);
  // Plus un jour est chargé, plus il est vert : les grosses journées se voient de loin.
  const heat = (p: DayPlan) => (p.units ? { background: `color-mix(in srgb, var(--brand2) ${Math.round(3 + (p.units / peak) * (p.d < now ? 6 : 15))}%, white)` } : undefined);
  return <div className={cx('flex min-w-0 flex-col', a.desk && 'min-h-0 flex-1 border-t border-line bg-white')}><div className="grid grid-cols-7 text-center text-[0.75rem] text-mute lg:border-b lg:border-line lg:text-left">{['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map((x) => <span key={x} className="py-1.5 lg:px-2.5">{x}</span>)}</div>
    <div ref={box} className={cx('grid grid-cols-7 max-lg:gap-1', a.desk && 'min-h-0 flex-1')} style={a.desk ? { gridTemplateRows: `repeat(${rows}, minmax(0,1fr))` } : undefined}>{cells.map((x) => { const p = plans.get(x)!, off = monthOf(x) !== monthOf(d), num = Number(x.slice(8));
      if (!a.desk) return <button key={x} type="button" data-drop={x} onClick={() => pick(x)} aria-label={`${shortDay(x)}, ${plural(p.stops.length, 'arrêt')}`} style={sel === x ? undefined : heat(p)} className={cx('flex h-12 flex-col items-center justify-center rounded-lg leading-tight', sel === x ? 'bg-brand text-white' : off && 'opacity-45', over === x && '!bg-tint')}><b className={cx('num text-[0.9375rem] font-semibold', x === now && sel !== x && 'text-brand2')}>{num}</b><span className={cx('num h-3.5 text-[0.6875rem]', sel === x ? 'text-white/80' : p.miss.length ? 'font-semibold text-warn' : 'text-mute')}>{p.stops.length ? plural(p.stops.length, 'arr.', 'arr.') : p.tasks.length ? '•' : ''}</span></button>;
      const all = [...p.rounds.flatMap((r) => r.road), ...p.tasks], cut = all.length > room ? room - 1 : room;
      return <div key={x} data-drop={x} onClick={(c) => { if (x >= now) a.open({ kind: 'new', day: x, at: c.currentTarget.getBoundingClientRect() }); }} style={heat(p)} className={cx('min-w-0 overflow-hidden border-b border-r border-line px-1.5 pt-1', off && 'opacity-60', over === x && '!bg-tint')}><button type="button" onClick={(c) => { c.stopPropagation(); pick(x); }} className="flex h-6 w-full items-center gap-1 text-left"><b className={cx('num grid h-5.5 min-w-5.5 place-items-center rounded-full px-1 text-[0.8125rem] font-semibold', x === now && 'bg-brand text-white')}>{num}</b><span className="flex-1" />{p.miss.length > 0 && <AlertTriangle className="size-3 text-warn" aria-label="Il manque des produits" />}<span className="num truncate text-[0.71875rem] text-mute">{p.units ? `${qty(p.units)} art.` : ''}</span></button>
        {all.slice(0, cut).map((e) => 'clientId' in e && 'planned' in e ? <button key={e.id} type="button" {...handle('stop', e.id, clientName(s, e.clientId), e.status === 'prevu', a)} className={cx('flex h-[1.3rem] w-full items-center gap-1.5 truncate rounded px-1 text-left text-[0.75rem] hover:bg-white', e.status === 'prevu' ? 'cursor-grab font-medium' : 'text-mute')}><span className={cx('size-1.5 shrink-0 rounded-full', stopTone(e, now)[0] === 'bad' ? 'bg-bad' : e.rest === 'ouvert' || e.status === 'ferme' ? 'bg-warn' : e.status === 'fait' ? 'bg-[#b7c6bf]' : e.planned.length ? 'bg-brand2' : 'bg-white ring-[1.5px] ring-inset ring-brand2')} /><span className="truncate">{clientName(s, e.clientId)}</span></button> : (() => { const t = e as Task, I = TI[t.kind]; return <button key={t.id} type="button" {...handle('task', t.id, t.title, !t.done, a)} className={cx('flex h-[1.3rem] w-full cursor-grab items-center gap-1.5 rounded px-1 text-left text-[0.75rem] hover:bg-white', t.done && 'text-mute line-through')}><I className="size-3 shrink-0 text-mute" /><span className="truncate">{t.title}</span></button>; })())}
        {all.length > cut && <button type="button" onClick={(c) => { c.stopPropagation(); pick(x); }} className="num px-1 text-[0.75rem] text-mute hover:text-ink">et {all.length - cut} de plus</button>}</div>; })}</div></div>;
}

/** Ce qui n'a pas encore sa place : on le tire vers un jour. */
function Side({ a, to }: { a: Act; to: Day }) {
  const s = useS(), now = useNow(), me = useMe(), [t, setT] = useState(''), over = useDrag((x) => x.item?.kind === 'task' && x.over?.day === null);
  const open = Object.values(s.tasks).filter((x) => !x.done), late = open.filter((x) => x.date && x.date < now).sort((x, y) => x.date!.localeCompare(y.date!)), free = open.filter((x) => !x.date);
  const visits = useMemo(() => expectedOrders(s, now).filter((e) => !e.next && e.due && e.due <= to && e.every).slice(0, 12), [s, now, to]);
  const Task1 = ({ x }: { x: Task }) => <div onPointerDown={(p) => grab(p, { kind: 'task', id: x.id, label: x.title }, a.drop)} className="-mx-2 cursor-grab rounded-lg hover:bg-soft/70 max-lg:select-none [&>div]:px-2"><TaskRow t={x} /></div>;
  return <><Sub t="À placer" n={visits.length} />{visits.length ? <div className="space-y-1.5">{visits.map((e) => { const lag = diffDays(now, e.due!), c = s.clients[e.clientId]; return <button key={e.clientId} type="button" data-j={`client:${e.clientId}`} onPointerDown={(p) => grab(p, { kind: 'visit', id: e.clientId, label: clientName(s, e.clientId) }, a.drop)} onClick={() => openForm('order', { clientId: e.clientId })} className="card flex w-full cursor-grab select-none items-center gap-2 px-2.5 py-2 text-left ring-1 ring-line hover:shadow-md"><GripVertical className="size-3.5 shrink-0 text-faint" /><span className="min-w-0 flex-1"><span className="block truncate text-[0.8125rem] font-semibold max-lg:text-[0.9375rem]">{clientName(s, e.clientId)}</span><span className={cx('block truncate text-[0.75rem]', lag > 7 ? 'text-warn' : 'text-mute')}>{c.mode === 'commande' ? 'commande d’habitude' : 'à revoir'} {lag > 0 ? `depuis ${plural(lag, 'jour')}` : sayDay(e.due!, now)}</span></span></button>; })}</div> : <p className="text-[0.8125rem] text-mute">Tous les clients habituels ont leur jour.</p>}
    <div data-drop="" className={cx('-mx-2 rounded-lg px-2 pb-1', over && 'bg-tint')}>{late.length > 0 && <Sub t="Tâches en retard" n={late.length} />}{late.map((x) => <Task1 key={x.id} x={x} />)}<Sub t="Tâches sans date" n={free.length} />{free.map((x) => <Task1 key={x.id} x={x} />)}<form onSubmit={(e) => { e.preventDefault(); if (t.trim() && act('task.save', { id: uid(), title: t.trim(), kind: 'tache', who: me.id }, { quiet: true })) setT(''); }} className="relative"><Plus className="pointer-events-none absolute left-0 top-1/2 size-4 -translate-y-1/2 text-faint" /><input value={t} onChange={(e) => setT(e.target.value)} aria-label="Ajouter une tâche" placeholder="Ajouter une tâche" className="h-9 w-full bg-transparent pl-6 placeholder:text-mute focus:outline-none" /></form></div></>;
}

/** Un arrêt touché : les quantités et le jour se changent ici même. */
function QuickStop({ id, close }: { id: Id; close: () => void }) {
  const s = useS(), now = useNow(), names = useNames(), x = s.stops[id], [ls, setLs] = useState<Line[]>(x?.planned ?? []), [d, setD] = useState<Day>(x?.date ?? now); if (!x) return null;
  const c = s.clients[x.clientId], free = x.status === 'prevu', dirty = free && (d !== x.date || JSON.stringify(ls) !== JSON.stringify(x.planned)), f = flag(s, x, now), note = x.note || c?.driverNote, late = free && x.date < now, full = () => { close(); go(`/passage/${id}`); };
  const save = () => { if (act('stop.update', { id, ...(d !== x.date ? { date: d } : {}), lines: ls })) close(); };
  return <div className="space-y-3 p-4 max-lg:px-0 max-lg:pt-0"><div><div className="flex items-start gap-2"><p className="flex-1 text-[1rem] font-semibold leading-snug">{clientName(s, x.clientId)}</p><span className="mt-0.5 text-[0.8125rem] font-medium text-mute">{stopTone(x, now)[1]}</span></div><p className="text-[0.8125rem] text-mute first-letter:uppercase">{sayDay(x.date, now)}{x.driverId && names[x.driverId] ? `, ${names[x.driverId]}` : ''}{x.result && ` à ${hour(x.result.at)}`}</p>{(f || note) && <p className="mt-1.5 text-[0.8125rem] leading-snug">{f && <b className={cx('mr-1.5 font-semibold', f[0])}>{f[1]}</b>}{note}</p>}</div>
    {late ? <div className="flex gap-1.5"><Btn size="sm" onClick={full}>Oui, je saisis</Btn><Btn size="sm" tone="soft" onClick={() => { act('stop.update', { id, date: now }); close(); }}>Non, aujourd’hui</Btn></div> : free ? <><Lines value={ls} onChange={setLs} usual={usualFor(s, x.clientId)} stock step={boxStep(s, x.clientId)} /><DayPick value={d} onChange={setD} label="Livrer" /></>
      : x.result && <Group label="Laissé"><ul className="card divide-y divide-line px-3 text-[0.875rem] ring-1 ring-line/70">{x.result.delivered.map((l) => <li key={l.p} className="flex justify-between py-1.5"><span>{s.products[l.p]?.name}</span><b className="num font-semibold">{qty(l.q)}</b></li>)}{!x.result.delivered.length && <li className="py-1.5 text-mute">Rien</li>}<li className="flex justify-between py-1.5"><span className="text-mute">{x.result.paid ? `Doit ${dt(linesTTC(x.result.sold))}, a payé` : 'À payer'}</span><b className="num font-semibold">{dt(x.result.paid?.amount ?? linesTTC(x.result.sold))}</b></li></ul></Group>}
    {!late && <div className="flex gap-1.5"><Btn tone="soft" className={dirty ? '' : 'flex-1'} onClick={full}>{free ? 'Tout voir' : x.invoiceId ? 'Voir, avec la facture' : 'Voir et facturer'}</Btn>{dirty && <Btn className="flex-1" onClick={save}>Enregistrer</Btn>}</div>}</div>;
}
function QuickTask({ id, close }: { id: Id; close: () => void }) {
  const s = useS(), now = useNow(), t = s.tasks[id], next = weekday(addDays(now, 1)) === 6 ? addDays(now, 2) : addDays(now, 1); if (!t) return null;
  return <div className="p-4"><div className="flex items-start gap-3"><span className="pt-0.5"><Tick t={t} /></span><div className="min-w-0 flex-1"><p className={cx('text-[0.9375rem] font-semibold leading-snug', t.done && 'text-mute line-through')}>{t.title}</p><p className="mt-0.5 text-[0.8125rem] text-mute first-letter:uppercase">{t.date ? sayDay(t.date, now) : 'sans date'}{t.time && ` à ${t.time}`}{t.clientId && `, ${clientName(s, t.clientId)}`}</p></div></div><div className="mt-3 flex gap-1.5"><Btn size="sm" tone="soft" onClick={() => { close(); openForm('task', { id }); }}>Modifier</Btn>{!t.done && t.date !== next && <Btn size="sm" tone="ghost" onClick={() => { act('task.save', { id, date: next }); close(); }}>Reporter à {sayDay(next, now)}</Btn>}</div></div>;
}
function QuickAdd({ day, close }: { day: Day; close: () => void }) {
  const s = useS(), now = useNow(), me = useMe(), [k, setK] = useState<'livraison' | 'tache'>('livraison'), [t, setT] = useState(''), exp = useMemo(() => expectedOrders(s, now).sort((a, b) => Number(!!a.next) - Number(!!b.next)), [s, now]);
  return <div className="space-y-3 p-3 max-lg:px-0"><div className="flex items-center justify-between gap-3"><span className="text-[0.875rem] font-semibold first-letter:uppercase">{sayDay(day, now)}</span><Tabs value={k} onChange={setK} className="w-44" items={[{ id: 'livraison', label: 'Livraison' }, { id: 'tache', label: 'Tâche' }]} /></div>
    {k === 'livraison' ? <ClientPicker label="" first={exp.map((e) => e.clientId)} note={(id) => { const e = exp.find((x) => x.clientId === id); return e?.next ? `prévu ${sayDay(e.next, now)}` : e?.last ? `vu ${sayDay(e.last, now)}` : ''; }} filter={(c) => exp.some((e) => e.clientId === c.id)} onChange={(id) => { if (id) { close(); openForm('order', { clientId: id, date: day }); } }} />
      : <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (t.trim() && act('task.save', { id: uid(), title: t.trim(), kind: 'tache', date: day, who: me.id })) close(); }}><Input autoFocus value={t} onChange={(e) => setT(e.target.value)} placeholder="Quoi" aria-label="Quoi" /><Btn type="submit" disabled={!t.trim()}>Ajouter</Btn></form>}</div>;
}
function Ghost() {
  const { item, x, y, w } = useDrag(); if (!item) return null;
  return createPortal(<div className="pointer-events-none fixed z-[90] flex max-w-64 rotate-[1.2deg] items-center gap-1.5 rounded-lg bg-white px-2.5 py-2 text-[0.8125rem] font-semibold shadow-(--shadow-pop)" style={{ left: x + 6, top: y - 16, minWidth: Math.min(w, 170) }}><GripVertical className="size-3.5 shrink-0 text-faint" /><span className="truncate">{item.label}</span></div>, document.body);
}

export default function Calendrier({ narrow }: { narrow?: boolean }) {
  const q = useStickyQuery('/aujourdhui'), now = useNow(), desk = useDesktop(), v = (q.get('vue') as V) ?? (desk ? 'semaine' : 'jour'), d = q.get('jour') ?? now, [o, setO] = useState<Open>(), [map, setMap] = useState(false), drop = useDrop();
  const to = (vue: V, jour = d) => go(`/aujourdhui?vue=${vue}${jour !== now ? `&jour=${jour}` : ''}`, true), step = (n: number) => to(v, v === 'mois' ? addMonths(d, n) : addDays(d, v === 'jour' ? n : 7 * n)), w = weekStart(d);
  const days = useMemo(() => { if (v !== 'mois') return Array.from({ length: 7 }, (_, i) => addDays(w, i)); const a = weekStart(monthOf(d) + '-01'); return Array.from({ length: monthOf(addDays(a, 35)) === monthOf(d) ? 42 : 35 }, (_, i) => addDays(a, i)); }, [v, d, w]);
  const plans = usePlans(days), p = plans.get(d)!, a: Act = { open: setO, drop, desk }, cap = (x: string) => x[0].toUpperCase() + x.slice(1), end = v === 'mois' ? days.at(-1)! : addDays(weekStart(d < now ? now : d), 6), shut = () => setO(undefined);
  const title = v === 'jour' ? `${cap(wd(d))} ${shortDay(d)}` : v === 'mois' ? cap(monthName(d)) : v === 'fournir' ? 'Ce qu’il faut fournir' : `${Number(w.slice(8))}${monthOf(w) === monthOf(addDays(w, 6)) ? '' : ` ${shortDay(w).split(' ')[1]}`} au ${shortDay(addDays(w, 6))}`;
  const here = v === 'jour' ? d === now : v === 'semaine' ? w === weekStart(now) : monthOf(d) === monthOf(now), nav = v !== 'fournir' && <span className="flex items-center"><IconBtn label="Avant" onClick={() => step(-1)}><ChevronLeft /></IconBtn><IconBtn label="Après" onClick={() => step(1)}><ChevronRight /></IconBtn>{!here && v !== 'jour' && <Btn size="sm" tone="ghost" onClick={() => to(v, now)}>Revenir</Btn>}</span>;
  // Le premier onglet ramène toujours à aujourd'hui ; ouvert sur un autre jour, il s'appelle « Jour ».
  const tabs = <Tabs big value={v} onChange={(x) => to(x, x === 'jour' ? now : d)} items={[{ id: 'jour', label: v === 'jour' && d !== now ? 'Jour' : 'Aujourd’hui' }, { id: 'semaine', label: 'Semaine' }, { id: 'mois', label: 'Mois' }, { id: 'fournir', label: 'À fournir' }]} />;
  useEffect(() => { if (!desk) return; const k = (e: KeyboardEvent) => { if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).matches?.('input,textarea,select') || document.querySelector('[data-sheet],[data-pop]')) return; const f = { j: () => to('jour'), s: () => to('semaine'), m: () => to('mois'), f: () => to('fournir'), a: () => to(v, now), ArrowLeft: () => step(-1), ArrowRight: () => step(1) }[e.key]; if (f) { e.preventDefault(); f(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
  const pop = o && (o.kind === 'stop' ? <QuickStop key={o.id} id={o.id} close={shut} /> : o.kind === 'task' ? <QuickTask id={o.id} close={shut} /> : <QuickAdd day={o.day} close={shut} />);
  const round = <div data-drop={d} data-board="" className="min-w-0 space-y-6 pb-4">{p?.stops.length ? <Board p={p} a={a} look="road" gap="space-y-2" /> : <Free d={d} a={a} />}</div>, chores = p && p.tasks.length > 0 && <><Sub t="À faire aussi" /><div className="space-y-1">{p.tasks.map((t) => <TaskChip key={t.id} t={t} a={a} />)}</div></>, loads = p && p.stops.some((x) => x.status === 'prevu' && x.planned.length);

  if (desk) return <><div className="flex h-14 shrink-0 items-center gap-4 px-5">{tabs}<h1 className="disp whitespace-nowrap text-[1.1875rem]">{title}</h1>{nav}{v === 'jour' && d !== now && <Btn size="sm" tone="ghost" className="-ml-3" onClick={() => to('jour', now)}>Aujourd’hui</Btn>}<span className="flex-1" /><Btn icon={<Plus />} onClick={() => openForm('order', { date: v === 'jour' && d >= now ? d : undefined })}>Livraison</Btn></div>
    {v === 'jour' && <div className="shrink-0 px-5 pb-3"><Strip days={days} d={d} plans={plans} pick={(x) => to('jour', x)} /></div>}
    <div className="flex min-h-0 flex-1">{v === 'fournir' ? <Fournir from={d < now ? now : d} /> : v === 'mois' ? <MonthGrid d={d} plans={plans} cells={days} a={a} pick={(x) => to('jour', x)} /> : v === 'semaine' ? <Week days={days} plans={plans} a={a} pick={(x) => to('jour', x)} />
      : <div className="flex min-w-0 flex-1 gap-6 overflow-y-auto border-t border-line px-5 pt-4"><div className="min-w-0 flex-1">{round}</div>{!narrow && <aside className="w-[310px] shrink-0 pb-16 [&>h2:first-child]:pt-0">{p.stops.length > 0 && <Carte key={d} stops={p.stops} className="card overflow-hidden ring-1 ring-line/70 [&>div]:h-48" />}{loads && <><Sub t="À charger dans le van" right={<Miss ls={p.miss} />} /><Load p={p} /></>}{chores}{d >= now && <Side a={a} to={end} />}</aside>}</div>}
      {!narrow && (v === 'semaine' || v === 'mois') && <aside className="w-[236px] shrink-0 overflow-y-auto border-t border-line px-3 pb-10"><Side a={a} to={end} /></aside>}</div>
    {o && <Popover at={o.at} w={o.kind === 'stop' ? 372 : 310} label={o.kind === 'new' ? 'Ajouter' : 'Détail'} onClose={shut}>{pop}</Popover>}<Ghost /></>;

  return <><div className="flex items-center pb-2"><h1 className="disp flex-1 text-[1.375rem]">{title}</h1>{nav}{v === 'jour' && p.stops.length > 0 && <IconBtn label="Carte" aria-pressed={map} className={map ? 'text-brand2' : ''} onClick={() => setMap(!map)}><MapIcon /></IconBtn>}<IconBtn label="Ajouter" className="text-brand2" onClick={(e) => setO({ kind: 'new', day: d < now ? now : d, at: e.currentTarget.getBoundingClientRect() })}><Plus className="!size-5.5" /></IconBtn></div>{tabs}
    {v === 'jour' && <><div className="my-3"><Strip days={days} d={d} plans={plans} pick={(x) => to('jour', x)} /></div>{map && <Carte stops={p.stops} className="card mb-3 overflow-hidden ring-1 ring-line/70 [&>div]:h-52" />}{round}{loads && <details className="group"><summary className="card flex min-h-11 cursor-pointer list-none items-center gap-2 px-3.5 text-[0.9375rem] font-medium ring-1 ring-line/70"><span className="flex-1">À charger dans le van</span>{p.miss.length ? <span className="text-[0.8125rem] font-medium text-warn">il manque {plural(p.miss.length, 'produit')}</span> : <span className="num text-[0.8125rem] text-mute">{plural(sum(p.stops.filter((x) => x.status === 'prevu'), plannedUnits), 'article')}</span>}<ChevronDown className="size-4 text-faint transition-transform group-open:rotate-180" /></summary><div className="mt-2"><Load p={p} /></div></details>}{chores}{d >= now && <Side a={a} to={end} />}</>}
    {v === 'semaine' && <>{days.filter((x) => weekday(x) !== 6 || plans.get(x)!.stops.length || plans.get(x)!.tasks.length).map((x) => <PhoneDay key={x} p={plans.get(x)!} a={a} pick={() => to('jour', x)} />)}<Side a={a} to={end} /></>}
    {v === 'mois' && <><div className="card mt-3 p-1.5 ring-1 ring-line/70"><MonthGrid d={d} plans={plans} cells={days} a={a} sel={d} pick={(x) => to('mois', x)} /></div><PhoneDay p={p} a={a} pick={() => to('jour', d)} /></>}
    {v === 'fournir' && <Fournir from={now} />}
    {o && <Sheet title={o.kind === 'new' ? 'Ajouter' : 'Livraison'} onClose={shut}>{pop}</Sheet>}<Ghost /></>;
}
function PhoneDay({ p, a, pick }: { p: DayPlan; a: Act; pick: () => void }) {
  const now = useNow(), over = useDrag((x) => !!x.item && x.over?.day === p.d);
  return <section data-drop={p.d} data-board="" className="pt-4"><button type="button" onClick={pick} className="flex w-full items-baseline gap-2 pb-1.5 text-left"><b className={cx('text-[0.9375rem] font-semibold first-letter:uppercase', p.d < now && 'text-mute')}>{wd(p.d)} {Number(p.d.slice(8))}</b>{p.d === now && <span className="text-[0.8125rem] font-semibold text-brand2">aujourd’hui</span>}<span className="flex-1" /><span className="num text-[0.8125rem] text-mute">{tally(p, now)}</span><ChevronRight className="size-3.5 self-center text-faint" /></button>
    {p.miss.length > 0 && <div className="-mt-0.5 pb-1.5"><Miss ls={p.miss} /></div>}{(p.stops.length > 0 || !p.tasks.length) && <div className={cx('card overflow-hidden ring-1', over ? 'ring-brand2' : 'ring-line/70')}>{p.stops.length ? <Board p={p} a={a} look="row" gap="divide-y divide-line" /> : <p className="px-3.5 py-2.5 text-[0.875rem] text-mute">{over ? 'Poser ici' : 'Rien de prévu'}</p>}</div>}{p.tasks.length > 0 && <div className="mt-1.5 space-y-1">{p.tasks.map((t) => <TaskChip key={t.id} t={t} a={a} />)}</div>}</section>;
}
