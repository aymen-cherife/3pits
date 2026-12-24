import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, GripVertical, Map as MapIcon, Plus } from 'lucide-react';
import type { Day, Id, Stop, Task } from '@/domain/types';
import { clientName, expectedOrders, plannedUnits, SLOT, stopsOn, timeline, toMin, toTime } from '@/domain/select';
import { lineText } from '@/domain/actions';
import { addDays, addMonths, diffDays, dt, hour, monthName, monthOf, plural, sayDay, shortDay, uid, units, wd, weekday, weekStart } from '@/domain/util';
import { act, toast, useDrivers, useMe, useNow, useS } from '../store';
import { go } from '../router';
import { openForm } from '../forms';
import { FIRST, grab, HOUR, LAST, useDrag, type Drop, type Item } from '../drag';
import { Btn, ClientPicker, cx, IconBtn, Input, List, Sheet, Tabs, useDesktop } from '../kit';
import { Popover, useStickyQuery } from '../pieces';
import { stopTone, stopValue, TaskRow, TI, Tick } from '../bits';
import Carte from './Carte';
import Fournir from './Fournir';

type S = ReturnType<typeof useS>;
type V = 'jour' | 'semaine' | 'mois' | 'fournir';
/** Tout ce qui se pose dans le calendrier, livraisons et tâches, sous une même forme. */
interface Ev { key: string; id: Id; day: Day; at?: number; exact: boolean; dur: number; title: string; sub: string; x?: Stop; t?: Task; done: boolean; tone: keyof typeof TONE }
const TONE = {
  livraison: 'bg-[#dff0e8] text-[#0a4633] border-brand2', passage: 'bg-white text-ink border-brand2/50 ring-1 ring-inset ring-line', fait: 'bg-soft text-mute border-[#b9c4bf]', alerte: 'bg-badbg text-bad border-bad', partiel: 'bg-warnbg text-warn border-warn',
  tache: 'bg-soft text-ink border-[#93a19b]', appel: 'bg-todobg text-[#184a94] border-todo', recup: 'bg-[#fbf0e2] text-[#7c420a] border-[#d08a3c]', production: 'bg-[#efebfb] text-[#47318f] border-[#7a62cf]',
};
const DOT: Record<keyof typeof TONE, string> = { livraison: 'bg-brand2', passage: 'bg-brand2/45', fait: 'bg-[#b9c4bf]', alerte: 'bg-bad', partiel: 'bg-warn', tache: 'bg-[#93a19b]', appel: 'bg-todo', recup: 'bg-[#d08a3c]', production: 'bg-[#7a62cf]' };

function useEvents(days: Day[]) {
  const s = useS(), now = useNow(), key = days.join();
  return useMemo(() => {
    const out = new Map<Day, Ev[]>(days.map((d) => [d, []]));
    for (const d of days) {
      const all = stopsOn(s, d), by = new Map<string, Stop[]>(); for (const x of all) by.set(x.driverId ?? '', [...(by.get(x.driverId ?? '') ?? []), x]);
      for (const xs of by.values()) { const at = timeline(xs); for (const x of xs) { const [tone] = stopTone(x, now), n = x.result ? units(x.result.delivered) : plannedUnits(x); out.get(d)!.push({ key: `s${x.id}`, id: x.id, day: d, at: at.get(x.id), exact: !!x.time || !!x.result, dur: SLOT - 5, title: clientName(s, x.clientId), sub: n ? plural(n, 'article') : x.result ? 'rien laissé' : 'passage', x, done: x.status === 'fait', tone: tone === 'bad' ? 'alerte' : x.rest === 'ouvert' || x.status === 'ferme' ? 'partiel' : x.status === 'fait' ? 'fait' : x.planned.length ? 'livraison' : 'passage' }); } }
    }
    for (const t of Object.values(s.tasks)) { const d = t.done ?? t.date; if (d && out.has(d)) out.get(d)!.push({ key: `t${t.id}`, id: t.id, day: d, at: t.time ? toMin(t.time) : undefined, exact: true, dur: 30, title: t.title, sub: '', t, done: !!t.done, tone: t.done ? 'fait' : t.kind }); }
    for (const l of out.values()) l.sort((a, b) => (a.at ?? -1) - (b.at ?? -1));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, now, key]);
}
const loose = (e: Ev): Item => ({ kind: e.x ? 'stop' : 'task', id: e.id, label: e.title, dur: e.dur });

/** Une seule règle pour tous les lâchers, quelle que soit la vue. */
function useDrop() {
  const s = useS(), now = useNow(), drivers = useDrivers(), ref = useRef({ s, now, drivers }); ref.current = { s, now, drivers };
  return useRef((i: Item, d: Drop) => {
    const { s, now, drivers } = ref.current, time = d.min !== undefined ? toTime(d.min) : d.loose ? null : undefined;
    if (d.day && d.day < now) return toast('Ce jour est déjà passé', 'bad');
    if (i.kind === 'task') { const t = s.tasks[i.id]; if (t.date === (d.day ?? undefined) && (time === undefined || (time ?? undefined) === t.time)) return; act('task.save', { id: i.id, date: d.day, ...(d.day ? (time !== undefined ? { time } : {}) : { time: null }) }); return; }
    if (!d.day) return;
    if (i.kind === 'stop') { const x = s.stops[i.id]; if (x.date === d.day && (time === undefined || (time ?? undefined) === x.time)) return; act('stop.update', { id: i.id, ...(x.date !== d.day ? { date: d.day } : {}), ...(time !== undefined ? { time } : {}) }); return; }
    const e = expectedOrders(s, now).find((x) => x.clientId === i.id); act('stop.plan', { id: uid(), clientId: i.id, date: d.day, driverId: drivers[0]?.id, lines: s.clients[i.id].mode === 'commande' ? e?.lines ?? [] : [], ...(time ? { time } : {}) });
  }).current;
}

type Open = { kind: 'ev'; e: Ev; at: DOMRect } | { kind: 'new'; day: Day; min?: number; at: DOMRect };
interface Act { open: (o: Open) => void; drop: (i: Item, d: Drop) => void; desk: boolean }
const touchOpen = (e: Ev) => (e.x ? go(`/passage/${e.id}`) : openForm('task', { id: e.id }));
const evProps = (e: Ev, a: Act) => ({
  'data-j': `${e.x ? 'stop' : 'task'}:${e.id}`, onPointerDown: (p: React.PointerEvent) => { p.stopPropagation(); if (!e.done && e.x?.status !== 'ferme') grab(p, loose(e), a.drop); },
  onClick: (c: React.MouseEvent) => { c.stopPropagation(); if (a.desk) a.open({ kind: 'ev', e, at: c.currentTarget.getBoundingClientRect() }); else touchOpen(e); },
});

/** Ligne d'événement : mois, tâches sans heure, liste de la semaine. */
function Chip({ e, a }: { e: Ev; a: Act }) {
  const moving = useDrag((d) => d.item?.id === e.id);
  return <div className={cx('flex h-[1.375rem] items-center gap-1 rounded-[5px] border-l-[3px] pl-1.5 text-[0.75rem] leading-none', TONE[e.tone], moving && 'opacity-35')}>{e.t && <Tick t={e.t} size={12} />}<button type="button" {...evProps(e, a)} className={cx('h-full min-w-0 flex-1 cursor-grab truncate text-left', e.done && e.t && 'line-through decoration-1')}>{e.x && e.at !== undefined && <span className="num mr-1 opacity-70">{toTime(e.at)}</span>}{e.title}</button></div>;
}

/** Place côte à côte ce qui se chevauche. */
function lanes(evs: Ev[]) {
  const out: { e: Ev; k: number; n: number }[] = []; let group: typeof out = [], end = -1;
  const close = () => { const n = Math.max(0, ...group.map((g) => g.k)) + 1; group.forEach((g) => (g.n = n)); out.push(...group); group = []; };
  for (const e of evs) { const a = e.at!; if (a >= end && group.length) close(); const used = group.filter((g) => g.e.at! + g.e.dur > a).map((g) => g.k); let k = 0; while (used.includes(k)) k++; group.push({ e, k, n: 1 }); end = Math.max(group.length === 1 ? 0 : end, a + e.dur); }
  if (group.length) close(); return out;
}
const CLAMP = (m: number, dur: number) => Math.max(FIRST * 60, Math.min(LAST * 60 - dur, m));
const minNow = () => toMin(hour(new Date().toISOString()));

function Column({ d, evs, a, wide }: { d: Day; evs: Ev[]; a: Act; wide: boolean }) {
  const s = useS(), now = useNow(), over = useDrag((x) => (x.item && x.over?.day === d && x.over.min !== undefined ? x.over.min : undefined)), item = useDrag((x) => x.item), t = minNow();
  const list = useMemo(() => lanes(evs.filter((e) => e.at !== undefined).map((e) => ({ ...e, at: CLAMP(e.at!, e.dur) })).sort((x, y) => x.at - y.at)), [evs]);
  const create = (c: React.MouseEvent) => { if (d < now) return; const b = c.currentTarget.getBoundingClientRect(), m = CLAMP(Math.floor((FIRST * 60 + ((c.clientY - b.top) / HOUR) * 60) / 30) * 30, 30); a.open({ kind: 'new', day: d, min: m, at: new DOMRect(b.left, b.top + ((m - FIRST * 60) / 60) * HOUR, b.width, 24) }); };
  return <div data-drop={d} data-grid="" onClick={create} className={cx('relative min-w-0 border-l border-line', d < now ? 'bg-bg/70' : 'cursor-cell', over !== undefined && 'bg-tint/40')} style={{ height: (LAST - FIRST) * HOUR }}>
    {Array.from({ length: LAST - FIRST - 1 }, (_, i) => <span key={i} className="pointer-events-none absolute inset-x-0 h-px bg-line/70" style={{ top: (i + 1) * HOUR }} />)}
    {list.map(({ e, k, n }) => { const real = evs.find((x) => x.key === e.key)!.at!, small = !wide; return <button key={e.key} type="button" {...evProps(e, a)} aria-label={`${toTime(real)}, ${e.title}, ${e.sub}`} className={cx('absolute overflow-hidden rounded-md border-l-[3px] px-1.5 text-left leading-tight transition-[top] duration-200', TONE[e.tone], !e.done && 'cursor-grab hover:brightness-97', item?.id === e.id && 'opacity-30')} style={{ top: ((e.at! - FIRST * 60) / 60) * HOUR + 1, height: (e.dur / 60) * HOUR - 2, left: `calc(${(100 * k) / n}% + 2px)`, width: `calc(${100 / n}% - ${k === n - 1 ? 8 : 4}px)` }}>
      <span className="flex h-full items-center gap-1.5">{wide && <span className={cx('num w-10 shrink-0 text-[0.75rem]', e.exact ? 'font-semibold' : 'opacity-60')}>{toTime(real)}</span>}{e.done && <Check className="size-3 shrink-0" strokeWidth={3} />}{!e.done && e.t && (() => { const I = TI[e.t.kind]; return <I className="size-3 shrink-0" />; })()}<span className="min-w-0 flex-1"><span className={cx('block truncate font-semibold', small ? 'text-[0.75rem]' : 'text-[0.8125rem]')}>{e.title}</span>{small ? <span className="num block truncate text-[0.6875rem] opacity-75">{toTime(real)}{e.sub && ` · ${e.sub}`}</span> : null}</span>{wide && e.x && <span className="min-w-0 max-w-[52%] shrink truncate text-[0.75rem] opacity-75 max-sm:max-w-24">{e.x.promise && !e.done && <b className="mr-1.5">avant {e.x.promise}</b>}{window.innerWidth < 640 ? e.sub : lineText(s, e.x.result?.delivered ?? e.x.planned) || e.sub}</span>}</span></button>; })}
    {over !== undefined && item && <span className="pointer-events-none absolute inset-x-0.5 z-10 rounded-md border-2 border-brand2 bg-tint/90 px-1.5 text-[0.75rem] font-semibold text-brand" style={{ top: ((over - FIRST * 60) / 60) * HOUR, height: (item.dur / 60) * HOUR }}><span className="block truncate">{toTime(over)} {item.label}</span></span>}
    {d === now && t > FIRST * 60 && t < LAST * 60 && <span className="pointer-events-none absolute inset-x-0 z-[5] h-px bg-bad" style={{ top: ((t - FIRST * 60) / 60) * HOUR }}><span className="absolute -left-1 -top-[3px] size-[7px] rounded-full bg-bad" /></span>}
  </div>;
}
function Loose({ d, evs, a }: { d: Day; evs: Ev[]; a: Act }) { const over = useDrag((x) => !!x.item && x.over?.day === d && !!x.over.loose); return <div data-drop={d} data-loose="" className={cx('min-h-7 min-w-0 space-y-0.5 border-l border-line p-0.5', over && 'bg-tint')}>{evs.filter((e) => e.at === undefined).map((e) => <Chip key={e.key} e={e} a={a} />)}</div>; }

/** Grille des heures, d'un jour ou d'une semaine. */
function Grid({ days, evs, a, pick }: { days: Day[]; evs: Map<Day, Ev[]>; a: Act; pick: (d: Day) => void }) {
  const now = useNow(), one = days.length === 1, tpl = { gridTemplateColumns: `44px ${days.map((d) => (weekday(d) === 6 && !evs.get(d)!.length && !one ? 'minmax(0,.45fr)' : 'minmax(0,1fr)')).join(' ')}` };
  return <div className="min-h-0 flex-1 overflow-y-auto border-t border-line bg-white "><div className="sticky top-0 z-20 border-b border-line bg-white">
    {!one && <div className="grid" style={tpl}><span />{days.map((d) => { const st = evs.get(d)!.filter((e) => e.x), ok = st.filter((e) => e.done).length; return <button key={d} type="button" onClick={() => pick(d)} className="flex h-10 items-center justify-between gap-1 border-l border-line px-2 hover:bg-bg"><span className="flex items-center gap-1.5 text-[0.8125rem] text-mute"><span className="capitalize">{wd(d)}</span><span className={cx('num grid h-6 min-w-6 place-items-center rounded-full px-1 text-[0.875rem] font-semibold', d === now ? 'bg-brand text-white' : 'text-ink')}>{Number(d.slice(8))}</span></span>{st.length > 0 && <span className="num text-[0.6875rem] text-mute">{ok ? `${ok}/${st.length}` : st.length}</span>}</button>; })}</div>}
    <div className="grid" style={tpl}><span className="pr-1.5 pt-1.5 text-right text-[0.625rem] leading-tight text-mute">sans heure</span>{days.map((d) => <Loose key={d} d={d} evs={evs.get(d)!} a={a} />)}</div></div>
    <div className="grid" style={tpl}><div className="relative">{Array.from({ length: LAST - FIRST - 1 }, (_, i) => <span key={i} className="num absolute right-1.5 -translate-y-1/2 text-[0.6875rem] text-mute" style={{ top: (i + 1) * HOUR }}>{FIRST + 1 + i} h</span>)}</div>{days.map((d) => <Column key={d} d={d} evs={evs.get(d)!} a={a} wide={one} />)}</div></div>;
}

function MonthGrid({ d, evs, cells, a, pick, sel }: { d: Day; evs: Map<Day, Ev[]>; cells: Day[]; a: Act; pick: (d: Day) => void; sel?: Day }) {
  const now = useNow(), over = useDrag((x) => (x.item ? x.over?.day : undefined)), rows = cells.length / 7, [h, setH] = useState(120), box = useRef<HTMLDivElement>(null), room = Math.max(1, Math.floor((h - 30) / 24));
  useEffect(() => { if (!a.desk || !box.current) return; const o = new ResizeObserver(([e]) => setH(e.contentRect.height / rows)); o.observe(box.current); return () => o.disconnect(); }, [a.desk, rows]);
  return <div className={cx('flex flex-col', a.desk && 'min-h-0 flex-1 border-t border-line bg-white')}><div className="grid grid-cols-7 text-center text-[0.75rem] text-mute lg:border-b lg:border-line lg:text-left">{['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map((x) => <span key={x} className="py-1.5 lg:px-2">{x}</span>)}</div>
    <div ref={box} className={cx('grid grid-cols-7', a.desk && 'min-h-0 flex-1')} style={a.desk ? { gridTemplateRows: `repeat(${rows}, minmax(0,1fr))` } : undefined}>{cells.map((x) => { const l = evs.get(x)!, off = monthOf(x) !== monthOf(d), num = <span className={cx('num grid h-6 min-w-6 place-items-center rounded-full px-1 text-[0.8125rem] font-medium', x === now ? 'bg-brand text-white' : sel === x ? 'bg-tint text-brand' : off && 'text-faint')}>{Number(x.slice(8))}</span>;
      if (!a.desk) return <button key={x} type="button" data-drop={x} onClick={() => pick(x)} aria-label={`${shortDay(x)}, ${plural(l.length, 'chose')}`} className={cx('flex h-12 flex-col items-center gap-1 rounded-lg pt-1', over === x && 'bg-tint')}>{num}<span className="flex h-1.5 gap-0.5">{l.slice(0, 4).map((e) => <span key={e.key} className={cx('size-[5px] rounded-full', DOT[e.tone])} />)}</span></button>;
      return <div key={x} data-drop={x} onClick={(c) => { if (x >= now) a.open({ kind: 'new', day: x, at: c.currentTarget.getBoundingClientRect() }); }} className={cx('min-w-0 overflow-hidden border-b border-r border-line p-1', off && 'bg-bg/70', over === x && 'bg-tint')}><button type="button" onClick={(c) => { c.stopPropagation(); pick(x); }} className="rounded-full hover:bg-soft">{num}</button><div className="mt-0.5 space-y-0.5">{l.slice(0, l.length > room ? room - 1 : room).map((e) => <Chip key={e.key} e={e} a={a} />)}{l.length > room && <button type="button" onClick={(c) => { c.stopPropagation(); pick(x); }} className="px-1.5 text-[0.75rem] text-mute hover:text-ink">{l.length - room + 1} de plus</button>}</div></div>; })}</div></div>;
}

/** Téléphone : une ligne par événement, on garde appuyé pour la déplacer. */
function Agenda({ d, evs, a, title }: { d: Day; evs: Ev[]; a: Act; title?: boolean }) {
  const now = useNow(), over = useDrag((x) => !!x.item && x.over?.day === d), item = useDrag((x) => x.item);
  return <section data-drop={d} className="mt-3">{title && <button type="button" onClick={() => go(`/aujourdhui?vue=jour&jour=${d}`, true)} className="mb-1 flex items-baseline gap-1.5 text-[0.875rem] font-semibold"><span className="capitalize">{wd(d)}</span><span className="num">{Number(d.slice(8))}</span>{d === now && <span className="font-normal text-brand2">aujourd’hui</span>}</button>}
    <div className={cx('card divide-y divide-line overflow-hidden ring-1 ring-line/70', over && '!bg-tint ring-2 !ring-brand2')}>{evs.map((e) => e.t ? <div key={e.key} onPointerDown={(p) => { if (!e.done) grab(p, loose(e), a.drop); }} className={cx('select-none', item?.id === e.id && 'opacity-30')}><TaskRow t={e.t} /></div> : <button key={e.key} type="button" {...evProps(e, a)} className={cx('flex min-h-11 w-full select-none items-center gap-2.5 px-3.5 py-1.5 text-left', item?.id === e.id && 'opacity-30')}><span className={cx('h-7 w-[3px] shrink-0 rounded-full', DOT[e.tone])} /><span className="num w-10 shrink-0 text-[0.8125rem] text-mute">{toTime(e.at!)}</span><span className={cx('min-w-0 flex-1 truncate text-[0.9375rem]', e.done && 'text-mute')}>{e.title}</span><span className="shrink-0 text-[0.8125rem] text-mute">{e.done && stopValue(e.x!) ? dt(stopValue(e.x!)) : e.sub}</span></button>)}{!evs.length && <p className="px-3.5 py-2.5 text-[0.875rem] text-mute">{over ? 'Poser ici' : 'Rien de prévu'}</p>}</div></section>;
}

/** À côté du calendrier : ce qui n'a pas encore sa place. On le tire vers un jour. */
function Side({ a, to, children }: { a: Act; to: Day; children?: React.ReactNode }) {
  const s = useS(), now = useNow(), me = useMe(), [t, setT] = useState(''), over = useDrag((x) => x.item?.kind === 'task' && x.over?.day === null);
  const open = Object.values(s.tasks).filter((x) => !x.done), late = open.filter((x) => x.date && x.date < now).sort((x, y) => x.date!.localeCompare(y.date!)), free = open.filter((x) => !x.date);
  const visits = useMemo(() => expectedOrders(s, now).filter((e) => !e.next && e.due && e.due <= to && e.every).slice(0, 12), [s, now, to]);
  const Task1 = ({ x }: { x: Task }) => <div onPointerDown={(p) => grab(p, { kind: 'task', id: x.id, label: x.title, dur: 30 }, a.drop)} className={cx('cursor-grab rounded-lg hover:bg-soft/70 [&>div]:px-2', a.desk ? '' : 'select-none')}><TaskRow t={x} /></div>;
  const H = ({ t, n }: { t: string; n?: number }) => <h2 className="flex items-center gap-1.5 px-2 pb-1 pt-4 text-[0.75rem] font-semibold text-mute">{t}{!!n && <span className="num font-normal">{n}</span>}</h2>;
  return <>{children}<div data-drop="" data-loose="" className={cx('px-2 pb-2', over && 'bg-tint')}><H t="Tâches" /><form onSubmit={(e) => { e.preventDefault(); if (t.trim() && act('task.save', { id: uid(), title: t.trim(), kind: 'tache', who: me.id }, { quiet: true })) setT(''); }} className="relative px-2"><Plus className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-faint" /><input value={t} onChange={(e) => setT(e.target.value)} aria-label="Ajouter une tâche" placeholder="Ajouter une tâche" className="h-8 w-full bg-transparent pl-6 placeholder:text-mute focus:outline-none" /></form>
    {late.length > 0 && <H t="En retard" n={late.length} />}{late.map((x) => <Task1 key={x.id} x={x} />)}{free.length > 0 && <H t="Sans date" n={free.length} />}{free.map((x) => <Task1 key={x.id} x={x} />)}</div>
    {visits.length > 0 && <div className="border-t border-line px-2 pb-4"><H t="À revoir, pas encore prévus" n={visits.length} />{visits.map((e) => { const lag = diffDays(now, e.due!); return <button key={e.clientId} type="button" data-j={`client:${e.clientId}`} onPointerDown={(p) => grab(p, { kind: 'visit', id: e.clientId, label: clientName(s, e.clientId), dur: SLOT - 5 }, a.drop)} onClick={() => openForm('order', { clientId: e.clientId })} className="flex w-full cursor-grab select-none items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-soft/70"><GripVertical className="size-3.5 shrink-0 text-faint" /><span className="min-w-0 flex-1 truncate text-[0.875rem]">{clientName(s, e.clientId)}</span><span className={cx('shrink-0 text-[0.75rem]', lag > 7 ? 'text-warn' : 'text-mute')}>{lag > 0 ? `${lag} j de retard` : sayDay(e.due!, now)}</span></button>; })}</div>}</>;
}

function EvCard({ e, close }: { e: Ev; close: () => void }) {
  const s = useS(), now = useNow(), x = e.x ? s.stops[e.id] : undefined, t = e.t ? s.tasks[e.id] : undefined, ls = x ? x.result?.delivered ?? x.planned : [], tomorrow = weekday(addDays(now, 1)) === 6 ? addDays(now, 2) : addDays(now, 1);
  const when = `${wd(e.day)} ${shortDay(e.day)}${e.at !== undefined ? `, ${e.exact ? '' : 'vers '}${toTime(e.at)}` : ''}`;
  if (t) return <div className="p-4"><div className="flex items-start gap-3"><span className="pt-0.5"><Tick t={t} /></span><div className="min-w-0 flex-1"><p className={cx('text-[0.9375rem] font-semibold leading-snug', t.done && 'text-mute line-through')}>{t.title}</p><p className="mt-0.5 text-[0.8125rem] text-mute">{when}{t.clientId && `, ${clientName(s, t.clientId)}`}</p></div></div><div className="mt-3 flex gap-1.5"><Btn size="sm" tone="soft" onClick={() => { close(); openForm('task', { id: t.id }); }}>Modifier</Btn>{!t.done && t.date !== tomorrow && <Btn size="sm" tone="ghost" onClick={() => { act('task.save', { id: t.id, date: tomorrow }); close(); }}>Reporter à {sayDay(tomorrow, now)}</Btn>}</div></div>;
  if (!x) return null; const c = s.clients[x.clientId], v = stopValue(x);
  return <div className="p-4"><div className="flex items-start justify-between gap-2"><p className="text-[0.9375rem] font-semibold leading-snug">{clientName(s, x.clientId)}</p><span className="mt-0.5 text-[0.75rem] font-medium text-mute">{stopTone(x, now)[1]}</span></div><p className="mt-0.5 text-[0.8125rem] text-mute">{when}{x.promise && <b className="font-semibold text-ink">, promis avant {x.promise}</b>}</p>
    {x.result?.ahead && <p className="mt-1.5 text-[0.8125rem] text-todo">Fait avant {x.result.ahead.join(', ')}</p>}{(x.note || c?.driverNote) && <p className="mt-1.5 text-[0.8125rem] leading-snug">{x.note || c.driverNote}</p>}
    {ls.length > 0 && <ul className="mt-2.5 border-t border-line pt-2 text-[0.8125rem]">{ls.slice(0, 7).map((l) => <li key={l.p} className="flex justify-between gap-3 py-0.5"><span className="truncate">{s.products[l.p]?.name}</span><span className="num font-medium">{l.q}</span></li>)}{ls.length > 7 && <li className="text-mute">et {ls.length - 7} autres</li>}</ul>}{v > 0 && <p className="mt-2 flex justify-between border-t border-line pt-2 text-[0.8125rem]"><span className="text-mute">Vendu</span><b className="num font-semibold">{dt(v)}</b></p>}
    <div className="mt-3 flex flex-wrap gap-1.5"><Btn size="sm" onClick={() => { close(); go(`/passage/${x.id}`); }}>Ouvrir</Btn>{x.status === 'prevu' && <><Btn size="sm" tone="soft" onClick={() => { close(); openForm('order', { stopId: x.id }); }}>Modifier</Btn>{x.date !== tomorrow && <Btn size="sm" tone="ghost" onClick={() => { act('stop.update', { id: x.id, date: tomorrow }); close(); }}>Reporter à {sayDay(tomorrow, now)}</Btn>}</>}</div></div>;
}
function QuickAdd({ day, min, close }: { day: Day; min?: number; close: () => void }) {
  const s = useS(), now = useNow(), me = useMe(), [k, setK] = useState<'livraison' | 'tache'>('livraison'), [t, setT] = useState(''), time = min === undefined ? undefined : toTime(min), exp = useMemo(() => expectedOrders(s, now).sort((a, b) => Number(!!a.next) - Number(!!b.next)), [s, now]);
  return <div className="space-y-3 p-3"><div className="flex items-center justify-between gap-3"><span className="text-[0.8125rem] font-medium first-letter:uppercase">{sayDay(day, now)}{time && `, ${time}`}</span><Tabs value={k} onChange={setK} className="w-40" items={[{ id: 'livraison', label: 'Livraison' }, { id: 'tache', label: 'Tâche' }]} /></div>
    {k === 'livraison' ? <ClientPicker label="" first={exp.map((e) => e.clientId)} note={(id) => { const e = exp.find((x) => x.clientId === id); return e?.next ? `prévu ${sayDay(e.next, now)}` : e?.last ? `vu ${sayDay(e.last, now)}` : ''; }} filter={(c) => exp.some((e) => e.clientId === c.id)} onChange={(id) => { if (id) { close(); openForm('order', { clientId: id, date: day, time }); } }} />
      : <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (t.trim() && act('task.save', { id: uid(), title: t.trim(), kind: 'tache', date: day, ...(time ? { time } : {}), who: me.id })) close(); }}><Input autoFocus value={t} onChange={(e) => setT(e.target.value)} placeholder="Quoi" aria-label="Quoi" /><Btn type="submit" disabled={!t.trim()}>Ajouter</Btn></form>}</div>;
}
function Ghost() {
  const { item, x, y, w, over } = useDrag(); if (!item || over?.min !== undefined) return null;
  return createPortal(<div className="pointer-events-none fixed z-[90] max-w-60 truncate rounded-md border-l-[3px] border-brand2 bg-white px-2 py-1 text-[0.8125rem] font-medium shadow-(--shadow-pop)" style={{ left: x + 8, top: y - 14, minWidth: Math.min(w, 130) }}>{item.label}</div>, document.body);
}

export default function Calendrier({ narrow }: { narrow?: boolean }) {
  const q = useStickyQuery('/aujourdhui'), s = useS(), now = useNow(), desk = useDesktop(), v = (q.get('vue') as V) ?? (desk ? 'semaine' : 'jour'), d = q.get('jour') ?? now, [o, setO] = useState<Open>(), [map, setMap] = useState(desk), drop = useDrop();
  const to = (vue: V, jour = d) => go(`/aujourdhui?vue=${vue}${jour !== now ? `&jour=${jour}` : ''}`, true), step = (n: number) => to(v, v === 'mois' ? addMonths(d, n) : addDays(d, v === 'jour' ? n : 7 * n)), w = weekStart(d);
  const days = useMemo(() => { if (v === 'jour' || v === 'fournir') return desk ? [d] : Array.from({ length: 7 }, (_, i) => addDays(w, i)); if (v === 'semaine') return Array.from({ length: 7 }, (_, i) => addDays(w, i)); const a = weekStart(monthOf(d) + '-01'); return Array.from({ length: monthOf(addDays(a, 35)) === monthOf(d) ? 42 : 35 }, (_, i) => addDays(a, i)); }, [v, d, w, desk]);
  const evs = useEvents(days), a: Act = { open: setO, drop, desk }, cap = (x: string) => x[0].toUpperCase() + x.slice(1), stops = stopsOn(s, d);
  const title = v === 'jour' ? `${cap(wd(d))} ${shortDay(d)}` : v === 'mois' ? cap(monthName(d)) : v === 'fournir' ? 'À fournir' : `${Number(w.slice(8))}${monthOf(w) === monthOf(addDays(w, 6)) ? '' : ` ${shortDay(w).split(' ')[1]}`} au ${shortDay(addDays(w, 6))}`;
  const nav = v !== 'fournir' && <span className="flex items-center"><IconBtn label="Avant" onClick={() => step(-1)}><ChevronLeft /></IconBtn><IconBtn label="Après" onClick={() => step(1)}><ChevronRight /></IconBtn>{(v === 'jour' ? d !== now : v === 'semaine' ? w !== weekStart(now) : monthOf(d) !== monthOf(now)) && <Btn size="sm" tone="ghost" onClick={() => to(v, now)}>Aujourd’hui</Btn>}</span>;
  const tabs = <Tabs value={v} onChange={(x) => to(x)} items={[{ id: 'jour', label: 'Jour' }, { id: 'semaine', label: 'Semaine' }, { id: 'mois', label: 'Mois' }, { id: 'fournir', label: 'À fournir' }]} />, end = v === 'mois' ? days.at(-1)! : addDays(weekStart(d < now ? now : d), 6);
  useEffect(() => { if (!desk) return; const k = (e: KeyboardEvent) => { if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).matches?.('input,textarea,select') || document.querySelector('[data-sheet],[data-pop]')) return; const f = { j: () => to('jour'), s: () => to('semaine'), m: () => to('mois'), f: () => to('fournir'), a: () => to(v, now), ArrowLeft: () => step(-1), ArrowRight: () => step(1) }[e.key]; if (f && v !== undefined) { e.preventDefault(); f(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
  const pop = o && (o.kind === 'ev' ? <EvCard e={o.e} close={() => setO(undefined)} /> : <QuickAdd day={o.day} min={o.min} close={() => setO(undefined)} />);

  if (desk) return <><div className="flex h-13 shrink-0 items-center gap-2 px-5"><h1 className="disp min-w-36 text-[1.125rem]">{title}</h1>{nav}<span className="flex-1" />{tabs}<Btn size="sm" icon={<Plus />} onClick={() => openForm('order', { date: v === 'jour' && d >= now ? d : undefined })}>Livraison</Btn></div>
    <div className="flex min-h-0 flex-1">{v === 'fournir' ? <Fournir from={d < now ? now : d} /> : v === 'mois' ? <MonthGrid d={d} evs={evs} cells={days} a={a} pick={(x) => to('jour', x)} /> : <Grid days={days} evs={evs} a={a} pick={(x) => to('jour', x)} />}
      {!narrow && v !== 'fournir' && <aside className="w-[270px] shrink-0 overflow-y-auto border-l border-t border-line bg-bg pb-6"><Side a={a} to={end}>{v === 'jour' && stops.length > 0 && <Carte key={d} stops={stops} className="border-b border-line bg-white [&>div]:h-56" />}</Side></aside>}</div>
    {o && <Popover at={o.at} label={o.kind === 'ev' ? o.e.title : 'Ajouter'} onClose={() => setO(undefined)}>{pop}</Popover>}<Ghost /></>;

  return <><div className="flex items-center pb-2"><h1 className="disp flex-1 text-[1.375rem]">{title}</h1>{nav}{v === 'jour' && stops.length > 0 && <IconBtn label="Carte" aria-pressed={map} className={map ? 'text-brand2' : ''} onClick={() => setMap(!map)}><MapIcon /></IconBtn>}<IconBtn label="Ajouter" className="text-brand2" onClick={(e) => setO({ kind: 'new', day: d < now ? now : d, at: e.currentTarget.getBoundingClientRect() })}><Plus className="!size-5.5" /></IconBtn></div>{tabs}
    {v === 'jour' && <><div className="mt-2 grid grid-cols-7">{days.map((x) => <DayDot key={x} x={x} on={x === d} evs={evs.get(x)!} pick={() => to('jour', x)} />)}</div>{map && <Carte stops={stops} className="card mb-2 overflow-hidden [&>div]:h-52" />}<div className="-mx-4 mt-1"><Grid days={[d]} evs={evs} a={a} pick={() => {}} /></div></>}
    {v === 'semaine' && <>{days.filter((x) => weekday(x) !== 6 || evs.get(x)!.length).map((x) => <Agenda key={x} d={x} evs={evs.get(x)!} a={a} title />)}<List className="mt-5"><Side a={a} to={end} /></List></>}
    {v === 'mois' && <><div className="card mt-3 p-1.5"><MonthGrid d={d} evs={evs} cells={days} a={a} sel={d} pick={(x) => to('mois', x)} /></div><p className="mt-4 text-[0.875rem] font-semibold first-letter:uppercase">{sayDay(d, now)}</p><Agenda d={d} evs={evs.get(d) ?? []} a={a} /></>}
    {v === 'fournir' && <Fournir from={now} />}
    {o && <Sheet title="Ajouter" onClose={() => setO(undefined)}><div className="-mx-3">{pop}</div></Sheet>}<Ghost /></>;
}
function DayDot({ x, on, evs, pick }: { x: Day; on: boolean; evs: Ev[]; pick: () => void }) { const now = useNow(), over = useDrag((d) => !!d.item && d.over?.day === x && d.over.min === undefined); return <button type="button" data-drop={x} onClick={pick} aria-pressed={on} className={cx('flex flex-col items-center gap-0.5 rounded-lg py-1.5', over && 'bg-tint')}><span className="text-[0.6875rem] text-mute">{wd(x)}</span><span className={cx('num grid size-7.5 place-items-center rounded-full text-[0.9375rem] font-medium', on ? 'bg-brand text-white' : x === now && 'text-brand2')}>{Number(x.slice(8))}</span><span className="flex h-1.5 gap-0.5">{evs.slice(0, 4).map((e) => <span key={e.key} className={cx('size-[5px] rounded-full', DOT[e.tone])} />)}</span></button>; }
