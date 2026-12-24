import { motion } from 'motion/react';
import { Check, Factory, Phone, ShoppingBag } from 'lucide-react';
import type { Day, Id, Stop, Task } from '@/domain/types';
import { linesTTC } from '@/domain/select';
import { hour, sayDay, uid } from '@/domain/util';
import { act, useMe, useNames, useNow, useS } from './store';
import { openForm } from './forms';
import { cx, Pill, type Tone } from './kit';

export function stopTone(x: Stop, now: Day): [Tone, string] {
  if (x.status === 'fait') return x.rest === 'ouvert' ? ['warn', 'Partiel'] : ['ok', 'Livré'];
  if (x.status === 'ferme') return ['warn', 'Fermé'];
  if (x.date < now) return ['bad', 'À vérifier'];
  if (x.promise && x.date === now && hour(new Date().toISOString()) > x.promise) return ['bad', 'En retard'];
  return ['todo', x.planned.length ? 'À livrer' : 'Passage'];
}
export const StopPill = ({ x }: { x: Stop }) => { const [t, l] = stopTone(x, useNow()); return <Pill tone={t}>{l}</Pill>; };
export const stopValue = (x: Stop) => (x.result ? linesTTC(x.result.sold) : 0);

export const TI = { tache: Check, appel: Phone, recup: ShoppingBag, production: Factory };
/** Cocher fait vraiment la chose : une fabrication entre en stock, un achat récupéré aussi. */
export function tick(t: Task, now: Day) {
  if (t.done) return act('task.done', { id: t.id, done: false });
  if (t.kind === 'production') return act('production.done', { id: uid(), productId: t.productId, q: t.q, date: now, taskId: t.id });
  if (t.kind === 'recup' && t.lines?.length) return act('purchase.add', { id: uid(), supplier: t.supplier ?? '', kind: 'matiere', lines: t.lines, total: 0, date: now, paid: false, taskId: t.id });
  return act('task.done', { id: t.id, done: true });
}
export function Tick({ t, size = 18 }: { t: Task; size?: number }) {
  const now = useNow();
  return <button type="button" role="checkbox" aria-checked={!!t.done} aria-label={t.title} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); tick(t, now); }} className="-m-2 grid shrink-0 place-items-center p-2"><motion.span animate={{ scale: t.done ? [1, 1.2, 1] : 1 }} style={{ width: size, height: size }} className={cx('grid place-items-center rounded-full', t.done ? 'bg-brand2 text-white' : 'bg-white ring-[1.5px] ring-inset ring-[#a9b5b0] hover:ring-brand2')}>{t.done && <Check style={{ width: size * 0.65, height: size * 0.65 }} strokeWidth={3.5} />}</motion.span></button>;
}
const phoneOf = (s: ReturnType<typeof useS>, id?: Id) => (id ? s.clients[id]?.phone || s.clients[id]?.contacts?.[0]?.phone : undefined);
export function TaskRow({ t }: { t: Task }) {
  const s = useS(), now = useNow(), names = useNames(), me = useMe(), I = TI[t.kind], phone = t.kind === 'appel' ? phoneOf(s, t.clientId) : undefined, late = !!t.date && t.date < now && !t.done;
  return <div data-j={`task:${t.id}`} className="flex min-h-11 items-center gap-3 px-3.5 lg:min-h-9.5"><Tick t={t} /><button type="button" onClick={() => openForm('task', { id: t.id })} className="min-w-0 flex-1 py-1.5 text-left"><span className={cx('block text-[0.9375rem] leading-snug lg:text-[0.875rem]', t.done && 'text-mute line-through decoration-1')}>{t.title}</span>{(t.time || late || (t.who && t.who !== me.id)) && <span className="block text-[0.75rem] text-mute">{late && <span className="font-medium text-bad">prévu {sayDay(t.date!, now)}</span>}{[t.time, t.who && t.who !== me.id ? names[t.who] : ''].filter(Boolean).map((x, i) => <span key={i}>{i || late ? ', ' : ''}{x}</span>)}</span>}</button>
    {phone ? <a href={`tel:${phone.replace(/\s/g, '')}`} aria-label={`Appeler ${phone}`} className="press grid size-9 place-items-center rounded-lg text-brand2 hover:bg-tint lg:size-7"><Phone className="size-4" /></a> : t.kind !== 'tache' && <I className="size-4 text-faint" />}</div>;
}
