import { useState } from 'react';
import { motion } from 'motion/react';
import { dt0 } from '@/domain/util';

/** Colonnes simples : une seule série, valeur au survol, au toucher et au clavier. */
export function Columns({ data, goal, height = 150 }: { data: { label: string; name: string; value: number; now?: boolean }[]; goal?: number; height?: number }) {
  const [on, setOn] = useState<number | null>(null), max = Math.max(...data.map((d) => d.value), goal ?? 0, 1) * 1.08, i = on ?? data.length - 1, cur = data[i];
  return <figure>
    <figcaption className="mb-2 flex h-6 items-baseline justify-between gap-2 text-[0.875rem]"><span className="text-mute">{cur.name}</span><span className="num font-semibold">{dt0(cur.value)}</span></figcaption>
    <div className="relative" style={{ height }} onMouseLeave={() => setOn(null)}>
      <div className="absolute inset-x-0 bottom-0 h-px bg-line" />
      <div className="flex h-full items-end">{data.map((d, k) => <button key={k} type="button" aria-label={`${d.name} : ${dt0(d.value)}`} onMouseEnter={() => setOn(k)} onFocus={() => setOn(k)} onClick={() => setOn(k)} className="flex h-full flex-1 items-end justify-center"><motion.span initial={{ height: 0 }} animate={{ height: Math.max(3, (d.value / max) * height) }} transition={{ type: 'spring', stiffness: 160, damping: 22, delay: k * 0.025 }} className="block w-[58%] max-w-6 rounded-t-[4px]" style={{ background: k === i ? 'var(--brand2)' : 'color-mix(in srgb, var(--brand2) 32%, white)' }} /></button>)}</div>
      {!!goal && <div className="pointer-events-none absolute inset-x-0" style={{ bottom: (goal / max) * height }}><div className="border-t-[1.5px] border-dashed border-mute" /><span className="absolute right-0 top-0.5 bg-white/90 px-1 text-[0.75rem] text-mute">objectif {dt0(goal)}</span></div>}
    </div><div className="mt-1.5 flex" aria-hidden>{data.map((d, k) => <span key={k} className="flex-1 text-center text-[0.75rem] text-mute">{d.label}</span>)}</div></figure>;
}
/** Barres horizontales : nom à gauche, valeur au bout. */
export function Bars({ data }: { data: { name: string; value: number; text: string; onClick?: () => void }[] }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return <ul className="space-y-3">{data.map((d) => <li key={d.name}><button type="button" onClick={d.onClick} className="block w-full text-left"><span className="flex justify-between gap-3 text-[0.875rem]"><span className="truncate font-semibold">{d.name}</span><span className="num text-mute">{d.text}</span></span><span className="mt-1.5 block h-2"><motion.span initial={{ width: 0 }} animate={{ width: `${Math.max(1.5, (d.value / max) * 100)}%` }} className="block h-2 rounded-r-[4px] bg-brand2" /></span></button></li>)}</ul>;
}
export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const p = Math.min(1, max ? value / max : 0); return <div role="meter" aria-label={label} aria-valuenow={Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100} className="h-2.5 overflow-hidden rounded-full bg-tint"><motion.div initial={{ width: 0 }} animate={{ width: `${p * 100}%` }} transition={{ type: 'spring', stiffness: 90, damping: 20 }} className="h-full rounded-full bg-brand2" /></div>;
}
