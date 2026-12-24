import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Banknote, Boxes, CalendarPlus, Check, FileUp, Flame, HelpCircle, Package, Receipt, ShoppingBag, Sparkles, Store, Truck, UserPlus, Wallet } from 'lucide-react';
import { answerAction, questions, type Choice, type Question } from '@/domain/questions';
import { accounts, clientName, monthStats, openTasks, stopsOn, streak, withLate } from '@/domain/select';
import { addDays, dayOf, dt, dt0, hour, longDay, monthName, plural, qty, sayDay, shortDay, sum } from '@/domain/util';
import { act, api, pull, undo, useDrivers, useMe, useNames, useNow, useS, useStore } from '../store';
import { go } from '../router';
import { openForm } from '../forms';
import { askJarvis } from '../jarvis/state';
import { DayPits } from '../Logo';
import { Columns, Meter } from '../charts';
import { Area, Btn, cx, Empty, List, Pill, Row, Section, Thumb, useDesktop } from '../kit';

const ICON = { livraison: Truck, argent: Wallet, stock: Boxes, achat: ShoppingBag, client: Store, van: Truck, question: HelpCircle, jarvis: Sparkles };
const refPath = (r?: string) => { if (!r) return; const [k, id] = r.split(':'); return ({ stop: `/passage/${id}`, client: `/clients/${id}`, product: `/stock/${id}`, material: '/stock?vue=matieres', purchase: `/achat/${id}` } as Record<string, string>)[k]; };

export function useQuestions() { const s = useS(), now = useNow(), names = useNames(); return useMemo(() => questions(s, now, names), [s, now, names]); }
export const answeredToday = (s: ReturnType<typeof useS>, now: string) => Object.values(s.answers).filter((a) => dayOf(a.at) === now).length;

function Card({ q, onAnswer }: { q: Question; onAnswer: (c: Choice) => void }) {
  const I = ICON[q.icon], [reply, setReply] = useState(''), path = refPath(q.ref);
  return <div data-j={q.ref} className="flex min-h-[292px] flex-col p-5 text-white lg:min-h-[270px] lg:p-6">
    <div className="flex items-center justify-between"><span className="grid size-10 place-items-center rounded-full bg-white/12"><I className="size-5 text-mint" /></span>{path && <button type="button" onClick={() => go(path)} className="h-10 rounded-xl px-3 text-[15px] font-semibold text-white/80 hover:bg-white/10">Voir</button>}</div>
    <p className="disp mt-4 text-[23px] leading-[1.18] lg:text-[26px]">{q.text}</p>{q.detail && <p className="mt-2 text-[15.5px] leading-snug text-white/75">{q.detail}</p>}
    <div className="mt-auto pt-5">{q.reply ? <div className="flex items-end gap-2"><Area rows={1} aria-label="Ta réponse" placeholder="Ta réponse" value={reply} onChange={(e) => setReply(e.target.value)} className="min-h-13 text-ink" /><Btn tone="mint" disabled={!reply.trim()} onClick={() => { act('batch', { label: 'Réponse envoyée', actions: [{ type: 'ask.reply', payload: { id: q.reply, reply } }, { type: 'question.answer', payload: { qid: q.id, choice: 'Répondu' } }] }); setReply(''); }}>Envoyer</Btn></div>
      : <div className="flex flex-wrap gap-2">{q.choices.map((c) => <button key={c.label} type="button" onClick={() => onAnswer(c)} className={cx('press h-13 rounded-2xl px-5 text-[16.5px] font-bold', c.tone === 'main' ? 'min-w-[46%] flex-1 bg-mint text-ink lg:min-w-0 lg:flex-none lg:px-8' : 'flex-1 bg-white/14 hover:bg-white/20 lg:flex-none')}>{c.label}</button>)}</div>}</div></div>;
}

function Deck() {
  const all = useQuestions(), s = useS(), now = useNow(), [skip, setSkip] = useState<string[]>([]), qs = [...all.filter((q) => !skip.includes(q.id)), ...all.filter((q) => skip.includes(q.id))].slice(0, 5), q = qs[0], done = answeredToday(s, now);
  const answer = (c: Choice) => {
    if (!q) return;
    if (c.open && !c.actions) return go(c.open);
    if (act('batch', answerAction(q, c).payload)) { if (c.open) go(c.open); if (c.say) askJarvis(c.say); }
  };
  if (!q) return <div className="relative overflow-hidden rounded-[26px] bg-brand p-6 text-white"><motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex items-center gap-4"><span className="grid size-12 shrink-0 place-items-center rounded-full bg-mint text-ink"><Check className="size-7" strokeWidth={3} /></span><div><p className="disp text-[23px] leading-tight">Plus aucun trou.</p><p className="mt-1 text-white/75">{done ? `${plural(done, 'réponse')} aujourd’hui. Tout est à jour.` : 'Rien à te demander pour l’instant.'}</p></div></motion.div></div>;
  return <div className="relative pb-4">
    {qs.length > 2 && <div className="absolute inset-x-7 bottom-0 h-16 rounded-[26px] bg-brand opacity-30" />}{qs.length > 1 && <div className="absolute inset-x-3.5 bottom-2 h-16 rounded-[26px] bg-brand opacity-60" />}
    <div className="relative overflow-hidden rounded-[26px] bg-brand"><AnimatePresence mode="popLayout" initial={false}><motion.div key={q.id} initial={{ y: 26, opacity: 0, scale: 0.97 }} animate={{ y: 0, opacity: 1, scale: 1, x: 0, rotate: 0 }} exit={{ x: 380, rotate: 7, opacity: 0 }} transition={{ type: 'spring', stiffness: 330, damping: 32 }} drag={qs.length > 1 ? 'x' : false} dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={0.5} onDragEnd={(_, i) => { if (Math.abs(i.offset.x) > 110) setSkip((x) => [...x.filter((k) => k !== q.id), q.id]); }}><Card q={q} onAnswer={answer} /></motion.div></AnimatePresence></div>
  </div>;
}

const QUICK = [
  { t: 'Commande', I: CalendarPlus, f: () => openForm('order') }, { t: 'Facture', I: Receipt, f: () => openForm('invoice') }, { t: 'Encaisser', I: Banknote, f: () => openForm('pay') }, { t: 'Stock', I: Package, f: () => openForm('stock') },
  { t: 'Achat', I: ShoppingBag, f: () => openForm('buy') }, { t: 'Tâche', I: Check, f: () => openForm('task') }, { t: 'Client', I: UserPlus, f: () => openForm('client') }, { t: 'Importer', I: FileUp, f: () => go('/importer') },
];
const Quick = () => <div className="grid grid-cols-4 gap-2 lg:gap-2.5">{QUICK.map(({ t, I, f }) => <button key={t} type="button" onClick={f} className="press card flex h-22 flex-col items-center justify-center gap-2 px-1 text-[14.5px] font-semibold hover:bg-tint lg:h-24 lg:text-[15.5px]"><I className="size-6 text-brand2" strokeWidth={2.1} />{t}</button>)}</div>;

/** La tournée, en direct : chaque point est un arrêt. */
export function LiveRoad() {
  const s = useS(), now = useNow(), drivers = useDrivers();
  return <div className="space-y-2">{drivers.map((d) => {
    const st = stopsOn(s, now, d.id), done = st.filter((x) => x.status === 'fait').length, next = st.find((x) => x.status === 'prevu'), route = s.routes[`${now}|${d.id}`], last = st.filter((x) => x.result).sort((a, b) => b.result!.at.localeCompare(a.result!.at))[0], cash = sum(st, (x) => x.result?.paid?.amount ?? 0), clock = hour(new Date().toISOString());
    if (!st.length) return <Row key={d.id} className="card" title={`${d.name} n’a pas de tournée aujourd’hui`} right={<Btn size="sm" tone="ghost" onClick={() => openForm('order', { date: now })}>Prévoir</Btn>} />;
    return <button key={d.id} type="button" onClick={() => go('/aujourdhui')} className="card block w-full p-4 text-left transition-colors hover:bg-tint/40">
      <span className="flex items-center justify-between gap-3"><span className="text-[17px] font-bold">{route?.back ? `${d.name} est rentré` : done ? `${d.name} est en route` : route?.loads.length ? `${d.name} a chargé` : `${d.name} n’est pas encore parti`}</span><span className="num text-[15.5px] font-semibold text-mute">{done}/{st.length}</span></span>
      <span className="relative mt-4 flex items-center" aria-hidden><span className="absolute inset-x-1 h-1 rounded-full bg-line" /><motion.span className="absolute left-1 h-1 rounded-full bg-brand2" initial={false} animate={{ width: `calc(${(100 * Math.max(0, done - 0.5)) / Math.max(1, st.length)}%)` }} />{[...st].sort((a, b) => Number(b.status === 'fait') - Number(a.status === 'fait')).map((x) => <span key={x.id} className="relative flex flex-1 justify-center"><span className={cx('grid size-6 place-items-center rounded-full ring-4 ring-white', x.status === 'fait' ? 'bg-brand2 text-white' : x.status === 'ferme' ? 'bg-warn text-white' : x === next ? 'bg-mint' : 'bg-line')}>{x.status === 'fait' ? <Check className="size-3.5" strokeWidth={4} /> : x === next && <Truck className="size-3.5" />}</span></span>)}</span>
      <span className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[15px] text-mute">{next && <span>Ensuite : <b className="text-ink">{clientName(s, next.clientId)}</b>{next.promise && ` avant ${next.promise}`}</span>}{cash > 0 && <span className="num">{dt(cash)} encaissés</span>}</span>
      {last?.result?.ahead && <span className="mt-2 block text-[15px] text-todo">Il a fait {clientName(s, last.clientId)} avant {last.result.ahead[0]}.</span>}{next?.promise && clock > next.promise && <span className="mt-2 block"><Pill tone="bad">Promis à {next.promise}, pas encore livré</Pill></span>}
    </button>; })}</div>;
}

export default function Topo() {
  const s = useS(), now = useNow(), me = useMe(), d = useDesktop(), qs = useQuestions(), jarvis = useStore((x) => x.session?.jarvis);
  useEffect(() => { if (jarvis) void api('/api/jarvis/matin', { brand: s.brand }).then((r) => r?.added && pull()).catch(() => {}); }, [jarvis, s.brand, now]);
  const m = useMemo(() => monthStats(s, now), [s, now]), acc = useMemo(() => Object.entries(withLate(accounts(s), now)), [s, now]), owed = sum(acc, ([, a]) => Math.max(0, a.balance)), late = sum(acc, ([, a]) => a.late), n = streak(s, now);
  const st = stopsOn(s, now), ts = openTasks(s, now).filter((t) => t.done || t.date), ans = answeredToday(s, now), ratio = (a: number, b: number) => (b ? a / b : 1);
  const parts = [ratio(ans, ans + Math.min(5, qs.length)), ratio(st.filter((x) => x.status !== 'prevu').length, st.length), ratio(ts.filter((t) => t.done).length, ts.length)], full = parts.every((p) => p >= 1), closed = !!s.days[now], h = Number(hour(new Date().toISOString()).slice(0, 2));
  const low = Object.values(s.products).filter((p) => !p.archived && p.low > 0 && (s.stock[p.id] ?? 0) <= p.low).sort((a, b) => (s.stock[a.id] ?? 0) / a.low - (s.stock[b.id] ?? 0) / b.low), week = m.weeks.at(-1)!, best = Math.max(...m.weeks.slice(0, -1).map((w) => w.ht)), goal = s.settings.weekGoal, delta = m.soldBefore ? Math.round((m.sold / m.soldBefore - 1) * 100) : undefined;

  const top = <div className="flex items-center gap-4 pb-5 pt-1"><DayPits parts={parts} size={70} dark={false} /><div className="min-w-0 flex-1"><h1 className="disp text-[28px] leading-none">{h >= 18 || h < 4 ? 'Bonsoir' : 'Bonjour'} {me.name}</h1><p className="mt-1.5 text-[15.5px] text-mute first-letter:uppercase">{longDay(now)}{n > 1 && <span className="ml-2 inline-flex items-center gap-1 font-semibold text-warn"><Flame className="size-4" />{n} jours bouclés</span>}</p><p className="num mt-1 text-[14.5px] text-mute">{[[ans, ans + Math.min(5, qs.length), 'réponses'], [st.filter((x) => x.status !== 'prevu').length, st.length, 'arrêts'], [ts.filter((t) => t.done).length, ts.length, 'tâches']].filter(([, b]) => b).map(([a, b, l], i) => <span key={l}>{i ? ' · ' : ''}<b className={a === b ? 'text-ok' : 'text-ink'}>{a}/{b}</b> {l}</span>)}</p></div></div>;
  const close = closed ? <p className="mt-3 flex items-center gap-2 text-[15.5px] font-semibold text-ok"><Check className="size-5" />Journée bouclée. À demain.</p> : full && <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-3 flex items-center gap-3 rounded-[22px] bg-mint p-4"><div className="flex-1"><p className="disp text-[20px] leading-tight">Tout est fait.</p><p className="text-[15px]">{plural(st.filter((x) => x.status === 'fait').length, 'livraison')}, {plural(ts.length, 'tâche')}. {n ? `Ça fera ${n + 1} jours d’affilée.` : ''}</p></div><Btn onClick={() => act('day.close', { date: now }, { text: 'Journée bouclée' })}>Boucler</Btn></motion.div>;
  const figures = <Section title="Où on en est"><div className="card p-5">
    <div className="flex items-end justify-between gap-3"><div><div className="text-[15px] text-mute first-letter:uppercase">Vendu en {monthName(now).split(' ')[0]}, hors taxe</div><div className="disp mt-1 text-[38px] leading-none">{dt0(m.sold)}</div></div>{delta !== undefined && <Pill tone={delta >= 0 ? 'ok' : 'warn'}>{delta >= 0 ? '+' : ''}{delta} % sur {monthName(addDays(now.slice(0, 7) + '-01', -1)).split(' ')[0]}</Pill>}</div>
    {goal && <div className="mt-5"><div className="mb-1.5 flex justify-between text-[15px]"><span>Cette semaine</span><span className="num text-mute"><b className="text-ink">{dt0(week.ht)}</b> sur {dt0(goal)}</span></div><Meter label="Objectif de la semaine" value={week.ht} max={goal} />{week.ht > best && best > 0 && <p className="mt-2 text-[15px] font-semibold text-ok">Meilleure semaine depuis deux mois.</p>}</div>}
    <div className="mt-6"><Columns data={m.weeks.map((w) => ({ label: shortDay(w.from).split(' ')[0], name: `Semaine du ${shortDay(w.from)}`, value: w.ht }))} height={110} /></div></div>
    <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={() => go('/argent')} className="press card p-4 text-left hover:bg-tint/40"><span className="block text-[15px] text-mute">On te doit</span><span className="disp mt-1 block text-[24px]">{dt0(owed)}</span>{late > 0 && <span className="mt-1 block text-[14.5px] font-semibold text-bad">{dt0(late)} en retard</span>}</button><button type="button" onClick={() => go('/argent?vue=paiements')} className="press card p-4 text-left hover:bg-tint/40"><span className="block text-[15px] text-mute">Reçu ce mois</span><span className="disp mt-1 block text-[24px]">{dt0(m.received)}</span>{m.spent > 0 && <span className="mt-1 block text-[14.5px] text-mute">{dt0(m.spent)} dépensés</span>}</button></div></Section>;
  const lows = low.length > 0 && <Section title="Bientôt à court" right={<Btn size="sm" tone="ghost" onClick={() => go('/aujourdhui?vue=fournir')}>À fournir<ArrowRight className="size-4" /></Btn>}><List>{low.slice(0, 4).map((p) => <Row key={p.id} j={`product:${p.id}`} left={<Thumb p={p} size={44} />} title={p.name} sub={`Alerte sous ${qty(p.low)}`} right={<Pill tone={(s.stock[p.id] ?? 0) <= 0 ? 'bad' : 'warn'}><span className="num">{qty(s.stock[p.id] ?? 0)}</span></Pill>} onClick={() => go(`/stock/${p.id}`)} />)}</List></Section>;
  const recent = <Section title="Dernières actions" right={<Btn size="sm" tone="ghost" onClick={() => go('/historique')}>Tout voir</Btn>}><Recent n={d ? 6 : 3} /></Section>;
  if (d) return <>{top}<div className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-start gap-7"><div><Deck />{close}<Section title="Plan de travail"><Quick /></Section><Section title="Sur la route"><LiveRoad /></Section></div><div>{figures}{lows}{recent}</div></div></>;
  return <>{top}<Deck />{close}<Section title="Plan de travail"><Quick /></Section><Section title="Sur la route"><LiveRoad /></Section>{figures}{lows}{recent}</>;
}
export function Recent({ n, refId }: { n: number; refId?: string }) {
  const s = useS(), names = useNames(), now = useNow(), ls = s.log.filter((l) => l.type !== 'question.answer' && l.type !== 'day.close' && (!refId || l.refs.includes(refId))).slice(-n).reverse();
  if (!ls.length) return <Empty text="Rien pour l’instant." />;
  return <List>{ls.map((l) => <Row key={l.id} title={<span className="text-[15.5px] font-medium">{l.text}</span>} sub={`${names[l.by] ?? ''}${l.via ? ' avec Jarvis' : ''}, ${sayDay(dayOf(l.at), now)} ${hour(l.at)}`} right={!l.locked && dayOf(l.at) >= addDays(now, -7) ? <UndoBtn id={l.id} /> : undefined} />)}</List>;
}
const UndoBtn = ({ id }: { id: string }) => <Btn size="sm" tone="ghost" onClick={() => void undo(id)}>Annuler</Btn>;
