import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import { go, useRoute } from './router';
import { cx, Pane } from './kit';

/** La liste garde son onglet, son tri et son défilement pendant qu'une fiche est ouverte à côté. */
const lastQ: Record<string, string> = {};
export function useStickyQuery(base: string) { const { path, q } = useRoute(); if (path === base) lastQ[base] = q.toString(); return new URLSearchParams(lastQ[base] ?? ''); }
export const baseUrl = (base: string) => base + (lastQ[base] ? `?${lastQ[base]}` : '');

/** Ordinateur : l'ensemble à gauche, le détail à droite. */
export function Split({ list, detail, base }: { list: ReactNode; detail?: ReactNode; base: string }) {
  const shut = () => go(baseUrl(base));
  useEffect(() => { if (!detail) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[data-sheet],[data-pop]') && !(e.target as Element).matches?.('input,textarea,select')) shut(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
  return <div className="flex h-full min-h-0"><div className="flex min-w-0 flex-1 flex-col">{list}</div>{detail && <motion.aside aria-label="Fiche" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.18 }} className="w-[430px] shrink-0 overflow-y-auto border-l border-line bg-bg px-5 pb-24 pt-4 xl:w-[470px]"><Pane.Provider value={shut}>{detail}</Pane.Provider></motion.aside>}</div>;
}
/** Barre d'une page sur ordinateur : titre, outils, actions, une seule ligne. */
export const Bar = ({ title, children, right }: { title?: ReactNode; children?: ReactNode; right?: ReactNode }) => <div className="flex h-13 shrink-0 items-center gap-3 px-5">{title && <h1 className="disp mr-1 whitespace-nowrap text-[1.125rem]">{title}</h1>}{children}<span className="flex-1" />{right}</div>;

export interface Col<T> { id: string; h: ReactNode; w: string; right?: boolean; wide?: boolean; cell: (r: T) => ReactNode; sort?: (r: T) => string | number }
/** Tableau à la Coda : tri au clic, groupes repliables, cellules qui se modifient sur place, fiche au clic. `wide` : colonne cachée quand une fiche est ouverte. */
export function Table<T>({ name, cols, rows, id, onOpen, on, group, j, empty, narrow, foot }: { name: string; cols: Col<T>[]; rows: T[]; id: (r: T) => string; onOpen?: (r: T) => void; on?: string; group?: (r: T) => string; j?: (r: T) => string; empty?: ReactNode; narrow?: boolean; foot?: ReactNode }) {
  const [sort, setSort] = useState<{ c: string; d: 1 | -1 } | undefined>(() => { try { return JSON.parse(localStorage.getItem(`tri:${name}`) ?? 'null') ?? undefined; } catch { return; } }), [shut, setShut] = useState<Set<string>>(new Set()), box = useRef<HTMLDivElement>(null);
  const cs = cols.filter((c) => !(narrow && c.wide)), by = sort && cols.find((c) => c.id === sort.c)?.sort, tpl = { gridTemplateColumns: cs.map((c) => c.w).join(' ') };
  const sorted = by ? [...rows].sort((a, b) => { const x = by(a), y = by(b); return sort!.d * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))); }) : rows;
  const groups = group ? [...sorted.reduce((m, r) => { const g = group(r); m.set(g, [...(m.get(g) ?? []), r]); return m; }, new Map<string, T[]>())] : [['', sorted] as [string, T[]]];
  const click = (c: Col<T>) => { if (!c.sort) return; const n = sort?.c !== c.id ? { c: c.id, d: 1 as const } : sort.d === 1 ? { c: c.id, d: -1 as const } : undefined; setSort(n); try { localStorage.setItem(`tri:${name}`, JSON.stringify(n ?? null)); } catch { /* */ } };
  const move = (e: React.KeyboardEvent, r: T) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter') { e.preventDefault(); onOpen?.(r); } if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); const all = [...box.current!.querySelectorAll<HTMLElement>('[data-row]')], n = all[all.indexOf(e.currentTarget as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)]; n?.focus(); if (on && n) onOpen?.(rows.find((x) => id(x) === n.dataset.row)!); };
  return <div ref={box} role="table" aria-label={name} className="min-h-0 flex-1 overflow-auto border-t border-line bg-white pb-20">
    <div role="row" style={tpl} className="sticky top-0 z-10 grid h-8 items-center border-b border-line bg-white/95 px-5 text-[0.75rem] font-medium text-mute backdrop-blur">{cs.map((c) => <button key={c.id} type="button" role="columnheader" disabled={!c.sort} onClick={() => click(c)} className={cx('flex h-full min-w-0 items-center gap-1 pr-3', c.right && 'justify-end', c.sort && 'hover:text-ink')}><span className="truncate">{c.h}</span>{sort?.c === c.id && (sort.d === 1 ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />)}</button>)}</div>
    {!rows.length && <div className="mx-auto max-w-sm pt-10">{empty}</div>}
    {groups.map(([g, rs]) => <Fragment key={g}>{group && <button type="button" aria-expanded={!shut.has(g)} onClick={() => { const n = new Set(shut); if (n.has(g)) n.delete(g); else n.add(g); setShut(n); }} className="sticky top-8 z-[9] flex h-8 w-full items-center gap-1.5 border-b border-line bg-bg px-3.5 text-left text-[0.8125rem] font-semibold"><ChevronRight className={cx('size-3.5 text-mute transition-transform', !shut.has(g) && 'rotate-90')} />{g}<span className="num font-normal text-mute">{rs.length}</span></button>}
      {!shut.has(g) && rs.map((r) => <div key={id(r)} role="row" data-row={id(r)} data-j={j?.(r)} tabIndex={0} onKeyDown={(e) => move(e, r)} onClick={() => onOpen?.(r)} style={tpl} className={cx('grid min-h-10 items-center border-b border-line/80 px-5 text-[0.875rem] outline-none focus-visible:bg-soft', onOpen && 'cursor-pointer', on === id(r) ? 'bg-tint' : 'hover:bg-bg')}>{cs.map((c) => <div key={c.id} role="cell" className={cx('min-w-0 truncate pr-3', c.right && 'num text-right')}>{c.cell(r)}</div>)}</div>)}</Fragment>)}{foot}
  </div>;
}

/** Cellule qui se modifie sur place : clic, on tape, Entrée. Échap ne change rien. */
export function Edit({ value, onSave, num, label, show, className, blank }: { blank?: boolean; value: string | number | undefined; onSave: (v: string) => void; num?: boolean; label: string; show?: ReactNode; className?: string }) {
  const [v, setV] = useState<string>(), esc = useRef(false), t = value === undefined ? '' : String(value).replace('.', num ? ',' : '.'), end = () => { if (v !== undefined && v.trim() !== t && !(num && !blank && !v.trim()) && !(num && v !== '' && !Number.isFinite(Number(v.replace(',', '.'))))) onSave(num ? v.replace(',', '.') : v.trim()); setV(undefined); };
  if (v === undefined) return <button type="button" aria-label={`${label}, modifier`} title="Modifier" onClick={(e) => { e.stopPropagation(); esc.current = false; setV(t); }} className={cx('-mx-1.5 inline-flex h-7 min-w-10 max-w-full items-center rounded-md px-1.5 hover:bg-white hover:ring-1 hover:ring-inset hover:ring-line', num && 'justify-end', className)}><span className="truncate">{show ?? (t || <span className="text-faint">–</span>)}</span></button>;
  return <input autoFocus aria-label={label} inputMode={num ? 'decimal' : undefined} value={v} onClick={(e) => e.stopPropagation()} onFocus={(e) => e.target.select()} onChange={(e) => setV(num ? e.target.value.replace(/[^\d.,]/g, '') : e.target.value)} onBlur={() => { if (!esc.current) end(); esc.current = false; }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { esc.current = true; setV(undefined); } }} className={cx('-mx-1.5 h-7 rounded-md bg-white px-1.5 ring-2 ring-inset ring-brand2 focus:outline-none', num ? 'num w-[4.5rem] text-right' : 'w-full')} />;
}

/** Petite fenêtre posée à côté de ce qu'on a touché. */
export function Popover({ at, onClose, children, w = 300, label }: { at: DOMRect; onClose: () => void; children: ReactNode; w?: number; label: string }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState<{ left: number; top: number }>();
  useLayoutEffect(() => { const put = () => { const h = ref.current!.offsetHeight, right = at.right + 8 + w < innerWidth - 8; setPos({ left: Math.max(8, right ? at.right + 8 : at.left - w - 8 > 8 ? at.left - w - 8 : Math.min(innerWidth - w - 8, at.left)), top: Math.max(8, Math.min(innerHeight - h - 8, right || at.left - w - 8 > 8 ? at.top - 4 : at.bottom + 6)) }); }; put(); const o = new ResizeObserver(put); o.observe(ref.current!); return () => o.disconnect(); }, [at, w]);
  useEffect(() => { const d = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as Element).closest('[data-sheet]')) onClose(); }, k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('mousedown', d); document.addEventListener('keydown', k); return () => { document.removeEventListener('mousedown', d); document.removeEventListener('keydown', k); }; }, [onClose]);
  return createPortal(<motion.div ref={ref} data-pop role="dialog" aria-label={label} initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.12 }} style={{ width: w, left: pos?.left ?? -999, top: pos?.top ?? 0 }} className="fixed z-40 max-h-[80vh] overflow-y-auto rounded-xl bg-white shadow-(--shadow-pop)">{children}</motion.div>, document.getElementById('app')!);
}
