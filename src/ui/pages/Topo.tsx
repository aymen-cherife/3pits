import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Banknote, Boxes, CalendarPlus, Check, FileUp, Flame, HelpCircle, Package, Receipt, ShoppingBag, Sparkles, Store, Truck, UserPlus, Wallet } from 'lucide-react';
import { answerAction, questions, type Choice, type Question } from '@/domain/questions';
import { accounts, clientName, monthStats, openTasks, plannedUnits, stopsOn, streak, timeline, toMin, toTime, withLate } from '@/domain/select';
import { addDays, dayOf, dt0, hour, longDay, monthName, plural, qty, sayDay, shortDay, sum } from '@/domain/util';
import { act, api, pull, undo, useDrivers, useMe, useNames, useNow, useS, useStore } from '../store';
import { go } from '../router';
import { openForm } from '../forms';
import { askJarvis } from '../jarvis/state';
import { DayPits } from '../Logo';
import { Columns } from '../charts';
import { StopPill, stopTone, TaskRow } from '../bits';
import { Btn, cx, Empty, Input, List, Row, Section, Thumb, useDesktop } from '../kit';

const ICON = { livraison: Truck, argent: Wallet, stock: Boxes, achat: ShoppingBag, client: Store, van: Truck, question: HelpCircle, jarvis: Sparkles };
const refPath = (r?: string) => { if (!r) return; const [k, id] = r.split(':'); return ({ stop: `/passage/${id}`, client: `/clients/${id}`, product: `/stock/${id}`, material: '/stock?vue=matieres', purchase: `/achat/${id}` } as Record<string, string>)[k]; };

export function useQuestions() { const s = useS(), now = useNow(), names = useNames(); return useMemo(() => questions(s, now, names), [s, now, names]); }
export const answeredToday = (s: ReturnType<typeof useS>, now: string) => Object.values(s.answers).filter((a) => dayOf(a.at) === now).length;

/** Une question et ses réponses. Une réponse fait l'action, elle ne se contente pas de cocher. */
function Ask({ q, onAnswer }: { q: Question; onAnswer: (c: Choice) => void }) {
  const I = ICON[q.icon], [reply, setReply] = useState(''), path = refPath(q.ref);
  return <div data-j={q.ref} className="flex gap-3 px-4 py-3"><I className="mt-0.5 size-4 shrink-0 text-brand2" /><div className="min-w-0 flex-1">
    <p className="text-[0.9375rem] font-medium leading-snug lg:text-[0.875rem]">{path ? <button type="button" onClick={() => go(path)} className="text-left hover:underline">{q.text}</button> : q.text}</p>{q.detail && <p className="mt-0.5 text-[0.8125rem] leading-snug text-mute">{q.detail}</p>}
    {q.reply ? <form className="mt-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (!reply.trim()) return; act('batch', { label: 'Réponse envoyée', actions: [{ type: 'ask.reply', payload: { id: q.reply, reply } }, { type: 'question.answer', payload: { qid: q.id, choice: 'Répondu' } }] }); setReply(''); }}><Input aria-label="Ta réponse" placeholder="Ta réponse" value={reply} onChange={(e) => setReply(e.target.value)} className="lg:!h-8" /><Btn type="submit" size="sm" className="!h-10 lg:!h-8" disabled={!reply.trim()}>Envoyer</Btn></form>
      : <div className="mt-2 flex flex-wrap gap-1.5">{q.choices.map((c) => <Btn key={c.label} size="sm" tone={c.tone === 'main' ? 'main' : 'soft'} onClick={() => onAnswer(c)}>{c.label}</Btn>)}</div>}</div></div>;
}
function Questions({ desk }: { desk: boolean }) {
  const all = useQuestions(), s = useS(), now = useNow(), [skip, setSkip] = useState<string[]>([]), qs = [...all.filter((q) => !skip.includes(q.id)), ...all.filter((q) => skip.includes(q.id))].slice(0, 5), done = answeredToday(s, now), q = qs[0];
  const answer = (q: Question) => (c: Choice) => { if (c.open && !c.actions) return go(c.open); if (act('batch', answerAction(q, c).payload)) { if (c.open) go(c.open); if (c.say) void askJarvis(c.say); } };
  const none = <p className="flex items-center gap-2 px-4 py-3.5 text-[0.875rem]"><Check className="size-4 text-ok" />{done ? `${plural(done, 'réponse')} aujourd’hui, plus rien à éclaircir.` : 'Rien à éclaircir.'}</p>;
  if (desk) return <Section title={qs.length ? `À éclaircir, ${qs.length}` : 'À éclaircir'}><List><AnimatePresence initial={false}>{qs.map((x) => <motion.div key={x.id} layout exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }}><Ask q={x} onAnswer={answer(x)} /></motion.div>)}</AnimatePresence>{!q && none}</List></Section>;
  return <Section title={qs.length ? `À éclaircir, ${qs.length}` : 'À éclaircir'} right={qs.length > 1 && <Btn size="sm" tone="ghost" className="-mr-3" onClick={() => setSkip((x) => [...x.filter((k) => k !== q.id), q.id])}>Plus tard</Btn>}><div className="card overflow-hidden ring-1 ring-line/70">{q ? <AnimatePresence mode="popLayout" initial={false}><motion.div key={q.id} initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -40, opacity: 0 }} transition={{ duration: 0.18 }} drag={qs.length > 1 ? 'x' : false} dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={0.4} onDragEnd={(_, i) => { if (Math.abs(i.offset.x) > 90) setSkip((x) => [...x.filter((k) => k !== q.id), q.id]); }}><Ask q={q} onAnswer={answer(q)} /></motion.div></AnimatePresence> : none}</div></Section>;
}

const QUICK = [
  { t: 'Livraison', I: CalendarPlus, f: () => openForm('order') }, { t: 'Encaisser', I: Banknote, f: () => openForm('pay') }, { t: 'Facture', I: Receipt, f: () => openForm('invoice') }, { t: 'Stock', I: Package, f: () => openForm('stock') },
  { t: 'Achat', I: ShoppingBag, f: () => openForm('buy') }, { t: 'Tâche', I: Check, f: () => openForm('task') }, { t: 'Client', I: UserPlus, f: () => openForm('client') }, { t: 'Importer', I: FileUp, f: () => go('/importer') },
];
const Quick = ({ desk }: { desk: boolean }) => desk ? <div className="flex flex-wrap gap-1.5">{QUICK.map(({ t, I, f }) => <Btn key={t} size="sm" tone="line" icon={<I className="text-brand2" />} onClick={f}>{t}</Btn>)}</div>
  : <div className="card grid grid-cols-4 py-1.5 ring-1 ring-line/70">{QUICK.map(({ t, I, f }) => <button key={t} type="button" onClick={f} className="press flex h-14 flex-col items-center justify-center gap-1 text-[0.75rem] font-medium"><I className="size-5 text-brand2" strokeWidth={1.9} />{t}</button>)}</div>;

/** Où en est chaque livreur, sur une ligne. */
function Road() {
  const s = useS(), now = useNow(), drivers = useDrivers();
  return <>{drivers.map((d) => {
    const st = stopsOn(s, now, d.id), done = st.filter((x) => x.status !== 'prevu').length, route = s.routes[`${now}|${d.id}`], last = st.filter((x) => x.result).sort((a, b) => b.result!.at.localeCompare(a.result!.at))[0], cash = sum(st, (x) => x.result?.paid?.amount ?? 0); if (!st.length) return null;
    return <div key={d.id} className="px-4 py-2.5"><div className="flex items-baseline justify-between gap-3 text-[0.875rem]"><span className="font-medium">{route?.back ? `${d.name} est rentré` : done ? `${d.name} est en route` : route?.loads.length ? `${d.name} a chargé` : `${d.name} n’est pas encore parti`}</span><span className="num text-[0.8125rem] text-mute">{done}/{st.length}{cash > 0 && `, ${dt0(cash)} encaissés`}</span></div><span className="mt-2 flex gap-[3px]" aria-hidden>{[...st].sort((a, b) => Number(a.status === 'prevu') - Number(b.status === 'prevu')).map((x) => <span key={x.id} className={cx('h-1 flex-1 rounded-full', x.status === 'fait' ? 'bg-brand2' : x.status === 'ferme' ? 'bg-warn' : 'bg-line')} />)}</span>{last?.result?.ahead && <p className="mt-1.5 text-[0.8125rem] text-todo">Il a fait {clientName(s, last.clientId)} avant {last.result.ahead[0]}.</p>}</div>; })}</>;
}
/** La journée dans l'ordre : arrêts à leur heure, puis ce qui n'en a pas. */
function Today({ max }: { max: number }) {
  const s = useS(), now = useNow(), st = stopsOn(s, now), at = useMemo(() => { const m = new Map<string, number>(); for (const id of new Set(st.map((x) => x.driverId))) for (const [k, v] of timeline(st.filter((x) => x.driverId === id))) m.set(k, v); return m; }, [st]), ts = openTasks(s, now).filter((t) => t.done || t.date), timed = ts.filter((t) => t.time), free = ts.filter((t) => !t.time);
  const line = [...st.map((x) => ({ k: x.id, m: at.get(x.id)!, x, t: undefined })), ...timed.map((t) => ({ k: t.id, m: toMin(t.time!), t, x: undefined }))].sort((a, b) => a.m - b.m), left = line.filter((l) => (l.x ? l.x.status === 'prevu' : !l.t!.done)), start = Math.max(0, line.indexOf(left[0]) - 1), show = line.length > max ? line.slice(Math.min(start, line.length - max), Math.min(start, line.length - max) + max) : line;
  return <Section title="Aujourd’hui" right={<Btn size="sm" tone="ghost" className="-mr-2.5" onClick={() => go('/aujourdhui?vue=jour')}>Calendrier</Btn>}><List><Road />{show.map((l) => l.t ? <TaskRow key={l.k} t={l.t} /> : <button key={l.k} type="button" data-j={`stop:${l.k}`} onClick={() => go(`/passage/${l.k}`)} className="flex min-h-11 w-full items-center gap-3 px-4 text-left hover:bg-bg lg:min-h-9.5"><span className="num w-9 shrink-0 text-[0.8125rem] text-mute">{toTime(l.m)}</span><span className={cx('min-w-0 flex-1 truncate text-[0.9375rem] lg:text-[0.875rem]', l.x!.status !== 'prevu' && 'text-mute')}>{clientName(s, l.x!.clientId)}</span>{l.x!.status === 'fait' && l.x!.rest !== 'ouvert' ? <Check className="size-4 text-ok" /> : l.x!.promise && l.x!.status === 'prevu' && stopTone(l.x!, now)[0] !== 'bad' ? <span className="text-[0.8125rem] text-mute">avant {l.x!.promise}</span> : (() => { const [t] = stopTone(l.x!, now), u = plannedUnits(l.x!); return t === 'todo' ? <span className="text-[0.8125rem] text-mute">{u ? plural(u, 'article') : 'passage'}</span> : <StopPill x={l.x!} />; })()}</button>)}
    {line.length > show.length && <button type="button" onClick={() => go('/aujourdhui?vue=jour')} className="block w-full px-4 py-2 text-left text-[0.8125rem] text-mute hover:bg-bg">{line.length - show.length === 1 ? 'Encore 1' : `Encore ${line.length - show.length}`} dans la journée</button>}{free.slice(0, max).map((t) => <TaskRow key={t.id} t={t} />)}{!line.length && !free.length && <div className="flex items-center justify-between px-4 py-3 text-[0.875rem] text-mute">Rien de prévu.<Btn size="sm" tone="ghost" onClick={() => openForm('order', { date: now })}>Prévoir</Btn></div>}</List></Section>;
}

export default function Topo() {
  const s = useS(), now = useNow(), me = useMe(), desk = useDesktop(), qs = useQuestions(), jarvis = useStore((x) => x.session?.jarvis);
  useEffect(() => { if (jarvis) void api('/api/jarvis/matin', { brand: s.brand }).then((r) => r?.added && pull()).catch(() => {}); }, [jarvis, s.brand, now]);
  const m = useMemo(() => monthStats(s, now), [s, now]), acc = useMemo(() => Object.values(withLate(accounts(s), now)), [s, now]), owed = sum(acc, (a) => Math.max(0, a.balance)), late = sum(acc, (a) => a.late), n = streak(s, now);
  const st = stopsOn(s, now), ts = openTasks(s, now).filter((t) => t.done || t.date), ans = answeredToday(s, now), ratio = (a: number, b: number) => (b ? a / b : 1), did = st.filter((x) => x.status !== 'prevu').length, ticked = ts.filter((t) => t.done).length;
  const parts = [ratio(ans, ans + Math.min(5, qs.length)), ratio(did, st.length), ratio(ticked, ts.length)], full = parts.every((p) => p >= 1), closed = !!s.days[now], h = Number(hour(new Date().toISOString()).slice(0, 2));
  const low = Object.values(s.products).filter((p) => !p.archived && p.low > 0 && (s.stock[p.id] ?? 0) <= p.low).sort((a, b) => (s.stock[a.id] ?? 0) / a.low - (s.stock[b.id] ?? 0) / b.low), week = m.weeks.at(-1)!, goal = s.settings.weekGoal, delta = m.soldBefore ? Math.round((m.sold / m.soldBefore - 1) * 100) : undefined, month = monthName(now).split(' ')[0], before = monthName(addDays(now.slice(0, 7) + '-01', -1)).split(' ')[0];
  const head = <div className="flex items-center gap-3"><DayPits parts={parts} size={desk ? 40 : 44} dark={false} /><div className="min-w-0 flex-1"><h1 className="disp text-[1.25rem] leading-tight lg:text-[1.1875rem]">{h >= 18 || h < 4 ? 'Bonsoir' : 'Bonjour'} {me.name}</h1><p className="text-[0.8125rem] text-mute first-letter:uppercase">{longDay(now)}<span className="num">{([[did, st.length, 'arrêts'], [ticked, ts.length, 'tâches']] as const).filter(([, b]) => b).map(([a, b, l]) => `, ${a}/${b} ${l}`).join('')}</span>{n > 1 && <span className="ml-2 inline-flex items-center gap-0.5 text-warn"><Flame className="size-3.5" />{n} jours bouclés</span>}</p></div>{closed ? <span className="flex items-center gap-1 text-[0.8125rem] font-medium text-ok"><Check className="size-4" />Bouclée</span> : full && <Btn size="sm" onClick={() => act('day.close', { date: now }, { text: n ? `Journée bouclée, ${n + 1} jours d’affilée` : 'Journée bouclée' })}>Boucler la journée</Btn>}</div>;
  const K = ({ l, v, sub, to }: { l: ReactNode; v: string; sub?: ReactNode; to: string }) => <button type="button" onClick={() => go(to)} className="min-w-0 bg-white px-4 py-3 text-left hover:bg-bg"><span className="block text-[0.8125rem] text-mute first-letter:uppercase">{l}</span><span className="disp num block text-[1.25rem] leading-snug">{v}</span><span className="block min-h-[1.2rem] text-[0.75rem] text-mute">{sub}</span></button>;
  const kpis = <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line ring-1 ring-line/70 lg:grid-cols-4"><K l={`Vendu en ${month}, HT`} v={dt0(m.sold)} to="/argent?vue=factures" sub={delta !== undefined && <span className={delta >= 0 ? 'text-ok' : 'text-warn'}>{delta >= 0 ? '+' : ''}{delta} % sur {before}</span>} />
    <K l="Cette semaine" v={dt0(week.ht)} to="/aujourdhui?vue=semaine" sub={goal ? <span className="flex items-center gap-2"><span className="h-1 flex-1 overflow-hidden rounded-full bg-line"><motion.span className="block h-full rounded-full bg-brand2" initial={{ width: 0 }} animate={{ width: `${Math.min(100, (100 * week.ht) / goal)}%` }} /></span>sur {dt0(goal)}</span> : ''} />
    <K l="On te doit" v={dt0(owed)} to="/argent" sub={late > 0 && <span className="text-bad">{dt0(late)} en retard</span>} /><K l={`Reçu en ${month}`} v={dt0(m.received)} to="/argent?vue=paiements" sub={m.spent > 0 && `${dt0(m.spent)} dépensés`} /></div>;
  const lows = low.length > 0 && <Section title="Bientôt à court" right={<Btn size="sm" tone="ghost" className="-mr-2.5" onClick={() => go('/aujourdhui?vue=fournir')}>À fournir</Btn>}><List>{low.slice(0, desk ? 5 : 4).map((p) => <Row key={p.id} j={`product:${p.id}`} left={<Thumb p={p} size={26} />} title={p.name} right={<span className="num text-[0.875rem]"><b className={cx('font-semibold', (s.stock[p.id] ?? 0) <= 0 ? 'text-bad' : 'text-warn')}>{qty(s.stock[p.id] ?? 0)}</b><span className="text-mute"> / {qty(p.low)}</span></span>} onClick={() => go(`/stock/${p.id}`)} />)}</List></Section>;
  const chart = <Section title="Ventes par semaine, HT"><div className="card p-4 ring-1 ring-line/70"><Columns data={m.weeks.map((w) => ({ label: shortDay(w.from).split(' ')[0], name: `Semaine du ${shortDay(w.from)}`, value: w.ht }))} height={84} /></div></Section>;
  const recent = <Section title="Dernières actions" right={<Btn size="sm" tone="ghost" className="-mr-2.5" onClick={() => go('/historique')}>Tout voir</Btn>}><Recent n={desk ? 4 : 3} /></Section>;
  if (desk) return <div className="h-full overflow-y-auto"><div className="mx-auto max-w-[1240px] space-y-4 px-6 pb-20 pt-5"><div className="flex items-center justify-between gap-6">{head}<Quick desk /></div>{kpis}<div className="grid grid-cols-3 items-start gap-5"><div><Questions desk /></div><div><Today max={9} /></div><div>{lows}{chart}{recent}</div></div></div></div>;
  return <>{head}<Questions desk={false} /><Section><Quick desk={false} /></Section><Section>{kpis}</Section><Today max={5} />{lows}{chart}{recent}</>;
}
export function Recent({ n, refId }: { n: number; refId?: string }) {
  const s = useS(), names = useNames(), now = useNow(), ls = s.log.filter((l) => l.type !== 'question.answer' && l.type !== 'day.close' && (!refId || l.refs.includes(refId))).slice(-n).reverse();
  if (!ls.length) return <Empty text="Rien pour l’instant." />;
  return <List>{ls.map((l) => <Row key={l.id} title={<span className="text-[0.8125rem] font-normal">{l.text}</span>} sub={`${names[l.by] ?? ''}${l.via ? ' avec Jarvis' : ''}, ${sayDay(dayOf(l.at), now)} ${hour(l.at)}`} right={!l.locked && dayOf(l.at) >= addDays(now, -7) ? <UndoBtn id={l.id} /> : undefined} />)}</List>;
}
const UndoBtn = ({ id }: { id: string }) => <Btn size="sm" tone="ghost" onClick={() => void undo(id)}>Annuler</Btn>;
