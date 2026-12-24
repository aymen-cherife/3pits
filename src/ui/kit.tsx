import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Camera, Check, ChevronLeft, ChevronRight, FileText, Loader2, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import type { Client, Id, Line, Product, State } from '@/domain/types';
import { dt, match, norm, qty } from '@/domain/util';
import { useS, dismiss, undo, useStore, shrink, upload, toast } from './store';
import { back, go } from './router';

export const cx = (...a: (string | false | undefined | null)[]) => a.filter(Boolean).join(' ');
export function useDesktop() {
  const [d, set] = useState(() => matchMedia('(min-width: 1024px)').matches);
  useEffect(() => { const m = matchMedia('(min-width: 1024px)'), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return d;
}

type BtnProps = { tone?: 'main' | 'soft' | 'line' | 'ghost' | 'bad' | 'mint' | 'white'; size?: 'sm' | 'md' | 'lg'; full?: boolean; busy?: boolean; icon?: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>;
const TONE = { main: 'bg-brand text-white hover:bg-brand2', soft: 'bg-soft text-ink hover:bg-line', line: 'bg-white text-ink ring-1 ring-inset ring-line hover:bg-bg', ghost: 'text-brand2 hover:bg-tint', bad: 'text-bad hover:bg-badbg', mint: 'bg-tint text-brand hover:brightness-97', white: 'bg-white text-ink hover:bg-bg' };
const SIZE = { sm: 'h-8 px-2.5 text-[0.8125rem] rounded-lg gap-1.5 max-lg:h-9 max-lg:px-3 max-lg:text-[0.875rem]', md: 'h-9 px-3.5 text-[0.875rem] rounded-lg gap-1.5 max-lg:h-10 max-lg:text-[0.9375rem] max-lg:rounded-[10px]', lg: 'h-9 px-4 text-[0.875rem] rounded-lg gap-2 max-lg:h-11 max-lg:text-[1rem] max-lg:rounded-xl' };
export function Btn({ tone = 'main', size = 'md', full, busy, icon, className, children, disabled, type = 'button', ...p }: BtnProps) {
  return <button type={type} disabled={disabled || busy} className={cx('press inline-flex items-center justify-center font-semibold disabled:opacity-40 [&>svg]:size-4 [&>svg]:shrink-0', TONE[tone], SIZE[size], full ? 'w-full min-w-0' : 'shrink-0', className)} {...p}>{busy ? <Loader2 className="size-4 animate-spin" /> : icon}{children}</button>;
}
export function IconBtn({ label, children, className, ...p }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} className={cx('press grid size-10 shrink-0 place-items-center rounded-lg text-mute hover:bg-soft hover:text-ink lg:size-8 [&>svg]:size-[1.125rem]', className)} {...p}>{children}</button>;
}

const PILL = { todo: 'bg-todobg text-todo', ok: 'bg-okbg text-ok', warn: 'bg-warnbg text-warn', bad: 'bg-badbg text-bad', plain: 'bg-soft text-mute', brand: 'bg-tint text-brand' };
export type Tone = keyof typeof PILL;
export const Pill = ({ tone = 'plain', children, className, icon }: { tone?: Tone; children: ReactNode; className?: string; icon?: ReactNode }) => <span className={cx('inline-flex h-[1.375rem] items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-[0.75rem] font-medium', PILL[tone], className)}>{icon}{children}</span>;

/** Vrai dans le volet de droite, sur ordinateur : la fiche s'ouvre à côté de la liste, sans la quitter. */
export const Pane = createContext<(() => void) | null>(null);
export function Head({ title, sub, right, onBack }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; onBack?: string | (() => void); big?: boolean }) {
  const shut = useContext(Pane);
  return (
    <div className="flex min-h-9 items-start gap-1 pb-3">
      {onBack && !shut && <IconBtn label="Retour" className="-ml-2 -mt-1" onClick={() => (typeof onBack === 'string' ? back(onBack) : onBack())}><ChevronLeft /></IconBtn>}
      <div className="min-w-0 flex-1"><h1 className={cx('disp leading-tight', onBack ? 'text-[1.1875rem]' : 'text-[1.375rem]')}>{title}</h1>{sub && <div className="mt-0.5 text-[0.8125rem] text-mute">{sub}</div>}</div>
      {(right || (shut && onBack)) && <div className="-mt-0.5 flex shrink-0 items-center gap-1.5">{right}{shut && onBack && <IconBtn label="Fermer la fiche" onClick={shut}><X /></IconBtn>}</div>}
    </div>
  );
}
export function Section({ title, right, children, className }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={cx('mt-5 first:mt-0', className)}>{title && <div className="mb-1.5 flex min-h-8 items-center justify-between gap-3"><h2 className="text-[0.8125rem] font-semibold text-mute">{title}</h2>{right}</div>}{children}</section>;
}
export const Empty = ({ text, action }: { text: string; action?: ReactNode }) => <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line px-5 py-6 text-center text-mute"><p className="max-w-[40ch] text-[0.875rem]">{text}</p>{action}</div>;
export function Row({ onClick, left, title, sub, right, j, className }: { onClick?: () => void; left?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode; j?: string; className?: string }) {
  const T = onClick ? 'button' : 'div';
  return <T type={onClick ? 'button' : undefined} data-j={j} onClick={onClick} className={cx('flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left lg:min-h-10.5', onClick && 'transition-colors hover:bg-bg/70 active:bg-soft', className)}>{left}<span className="min-w-0 flex-1"><span className="block text-[0.9375rem] font-medium leading-snug [overflow-wrap:anywhere] lg:text-[0.875rem]">{title}</span>{sub && <span className="block text-[0.8125rem] leading-snug text-mute">{sub}</span>}</span>{right !== undefined && <span className="shrink-0 text-right">{right}</span>}</T>;
}
export const List = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cx('card divide-y divide-line overflow-hidden ring-1 ring-line/70', className)}>{children}</div>;

export function Tabs<T extends string>({ value, onChange, items, className, dark, big }: { big?: boolean; value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode; n?: number }[]; className?: string; dark?: boolean }) {
  const id = useId();
  return <div role="tablist" className={cx('noscroll flex gap-0.5 overflow-x-auto rounded-[10px] p-0.5', dark ? 'bg-white/10' : 'bg-soft', className)}>{items.map((i) => (
    <button key={i.id} role="tab" type="button" aria-selected={value === i.id} onClick={() => onChange(i.id)} className={cx('relative h-9 flex-1 whitespace-nowrap rounded-lg px-2 text-[0.875rem] font-medium transition-colors ', big ? 'lg:px-4' : 'lg:h-7 lg:px-3 lg:text-[0.8125rem]', value === i.id ? 'text-ink' : dark ? 'text-white/80' : 'text-mute')}>
      {value === i.id && <motion.span layoutId={id} className="absolute inset-0 rounded-lg bg-white shadow-sm" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}<span className="relative">{i.label}{!!i.n && <span className="num ml-1.5 text-[0.8125rem] text-warn">{i.n}</span>}</span>
    </button>))}</div>;
}
export const Chip = ({ on, children, onClick, className }: { on?: boolean; children: ReactNode; onClick?: () => void; className?: string }) => <button type="button" aria-pressed={!!on} onClick={onClick} className={cx('press h-9 shrink-0 whitespace-nowrap rounded-lg px-3 text-[0.875rem] font-medium lg:h-8 lg:text-[0.8125rem]', on ? 'bg-brand text-white' : 'bg-white ring-1 ring-inset ring-line hover:bg-bg', className)}>{children}</button>;

/** Panneau : monte du bas sur téléphone, s'ouvre à droite sur ordinateur. */
const SheetCtx = createContext<() => void>(() => {});
export const useClose = () => useContext(SheetCtx);
export function Sheet({ title, onClose, children, foot, wide, plain }: { title: ReactNode; plain?: boolean; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean }) {
  const d = useDesktop(), ref = useRef<HTMLDivElement>(null), last = useRef<Element | null>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    last.current = document.activeElement; if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { const all = document.querySelectorAll('[data-sheet]'); if (all[all.length - 1] === ref.current) closeRef.current(); } if (e.key === 'Tab' && ref.current) { const f = [...ref.current.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,a[href]')]; if (!f.length) return; if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1)!.focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); } } };
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'; document.addEventListener('keydown', k);
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', k); (last.current as HTMLElement)?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-start lg:p-6 lg:pt-[9vh]">
      <motion.div className="absolute inset-0 bg-ink/25" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div ref={ref} data-sheet role="dialog" aria-modal="true" tabIndex={-1} aria-label={typeof title === 'string' ? title : undefined} className={cx('relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-bg shadow-(--shadow-pop) outline-none lg:max-h-[84vh] lg:rounded-xl', wide ? 'lg:w-[620px]' : 'lg:w-[460px]')}
        initial={d ? { opacity: 0, y: 10, scale: 0.985 } : { y: '100%' }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={d ? { opacity: 0, scale: 0.985 } : { y: '100%' }} transition={d ? { duration: 0.16 } : { type: 'spring', stiffness: 420, damping: 40 }}>
        {!plain && <div className="flex items-center gap-2 px-4 pb-2 pt-3 lg:px-5"><h2 className="disp min-w-0 flex-1 text-[1.0625rem] leading-tight">{title}</h2><IconBtn label="Fermer" className="-mr-2" onClick={onClose}><X /></IconBtn></div>}
        <SheetCtx.Provider value={onClose}><div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5 pt-1 lg:px-5">{children}</div>{foot && <div className="border-t border-line bg-white px-4 pt-2.5 lg:px-5" style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}>{foot}</div>}</SheetCtx.Provider>
      </motion.div>
    </div>
  );
}

const inputCls = 'h-10 w-full rounded-[10px] bg-white px-3 text-[1rem] text-ink lg:h-9 lg:rounded-lg lg:text-[0.875rem] ring-1 ring-inset ring-line placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-brand2';
export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) { return <label className={cx('block', className)}><span className="mb-1 block text-[0.8125rem] font-medium text-mute">{label}</span>{children}{hint && <span className="mt-1 block text-[0.75rem] text-mute">{hint}</span>}</label>; }
export const Group = ({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) => <div role="group" className={className}><div className="mb-1 text-[0.8125rem] font-medium text-mute">{label}</div>{children}</div>;
export const Input = ({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) => <input className={cx(inputCls, className)} {...p} />;
export const Area = ({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} className={cx(inputCls, '!h-auto py-2 leading-snug', className)} {...p} />;
export const Select = ({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) => <select className={cx(inputCls, className)} {...p}>{children}</select>;

/** Nombre tapé librement, virgule ou point. */
export function Num({ value, onChange, suffix, className, dec = 3, ...p }: { value: number | undefined; onChange: (v: number | undefined) => void; suffix?: string; dec?: number } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const show = (v?: number) => (v === undefined || Number.isNaN(v) ? '' : String(Math.round(v * 1000) / 1000).replace('.', ','));
  const [t, setT] = useState(show(value)), last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setT(show(value)); } }, [value]);
  return <span className="relative block"><input inputMode={dec ? 'decimal' : 'numeric'} value={t} onFocus={(e) => e.target.select()} onChange={(e) => { const x = e.target.value.replace(/[^\d.,]/g, ''); setT(x); const n = x === '' ? undefined : Number(x.replace(',', '.')); if (n === undefined || !Number.isNaN(n)) { last.current = n; onChange(n); } }} className={cx(inputCls, 'num', suffix && 'pr-10', className)} {...p} />{suffix && <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-[0.8125rem] text-mute">{suffix}</span>}</span>;
}
/** Montant en DT à l'écran, en millimes dans l'application. */
export const Money = ({ value, onChange, ...p }: { value?: number; onChange: (m: number | undefined) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) => <Num value={value === undefined ? undefined : value / 1000} onChange={(v) => onChange(v === undefined ? undefined : Math.round(v * 1000))} suffix="DT" {...p} />;

export function Stepper({ value, onChange, step = 1, big, min = 0, label, onRemove }: { value: number; onChange: (v: number) => void; step?: number; big?: boolean; min?: number; label: string; onRemove?: () => void }) {
  const b = cx('press grid shrink-0 place-items-center text-mute hover:bg-soft hover:text-ink disabled:opacity-30', big ? 'size-11' : 'size-9 lg:size-7.5');
  return <div className="flex shrink-0 items-center overflow-hidden rounded-lg bg-white ring-1 ring-inset ring-line focus-within:ring-brand2" role="group" aria-label={label}>
    {onRemove && value <= step ? <button type="button" aria-label={`Enlever ${label}`} className={b} onClick={onRemove}><Trash2 className="size-3.5" /></button> : <button type="button" tabIndex={-1} aria-label={`Moins, ${label}`} className={b} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}><Minus className="size-4" /></button>}
    <input aria-label={label} inputMode="numeric" value={value} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); onChange(Math.max(min, value + (e.key === 'ArrowUp' ? step : -step))); } }} onChange={(e) => onChange(Math.max(min, Number(e.target.value.replace(/\D/g, '')) || 0))} className={cx('num bg-transparent text-center font-semibold focus:outline-none', big ? 'w-14 !text-[1.25rem]' : 'w-10')} />
    <button type="button" tabIndex={-1} aria-label={`Plus, ${label}`} className={b} onClick={() => onChange(value + step)}><Plus className="size-4" /></button>
  </div>;
}
export const Toggle = ({ on, onChange, label, sub }: { on: boolean; onChange: (v: boolean) => void; label: ReactNode; sub?: ReactNode }) => (
  <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-4 py-1 text-left"><span className="min-w-0 flex-1"><span className="block text-[0.875rem] font-medium">{label}</span>{sub && <span className="mt-0.5 block text-[0.8125rem] text-mute">{sub}</span>}</span><span className={cx('flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors', on ? 'justify-end bg-brand2' : 'bg-[#b8c4c0]')}><motion.span layout className="size-5 rounded-full bg-white shadow-sm" transition={{ type: 'spring', stiffness: 600, damping: 36 }} /></span></button>
);

const HUES = ['#d8efe5', '#dfe7fb', '#ffe3d6', '#e6e0fb', '#d9eef6', '#f9dfe8'], INKS = ['#0a4a35', '#1b3f8f', '#8a3209', '#46319c', '#0b5570', '#8c1f49'];
const hue = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length;
export function Thumb({ p, size = 32 }: { p?: Product; size?: number }) {
  const [bad, setBad] = useState(false);
  if (p?.img && !bad) return <img src={p.img} alt="" width={size} height={size} loading="lazy" onError={() => setBad(true)} className="shrink-0 rounded-md bg-white object-cover ring-1 ring-inset ring-line" style={{ width: size, height: size }} />;
  const h = hue(p?.name ?? '?'); return <span aria-hidden className="grid shrink-0 place-items-center rounded-md font-medium" style={{ width: size, height: size, background: HUES[h], color: INKS[h], fontSize: size * 0.36 }}>{(p?.name ?? '?').split(' ').filter((w) => w.length > 2 && !/^(de|pot)$/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('')}</span>;
}
export function Face({ name, size = 30, img }: { name: string; size?: number; img?: string }) { const h = hue(name); return img ? <img src={img} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} /> : <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-medium" style={{ width: size, height: size, background: HUES[h], color: INKS[h], fontSize: size * 0.38 }}>{name.split(' ').filter((w) => !/^(de|la|le|du)$/i.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>; }

export const SearchBox = ({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean }) => (
  <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute" /><input type="search" autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className={cx(inputCls, 'pl-9')} /></div>
);

/** Choix d'un client : on tape, Entrée prend le premier. Création en une ligne si inconnu. */
export function ClientPicker({ value, onChange, onCreate, filter, label = 'Client', first, note }: { value?: Id; onChange: (id?: Id) => void; onCreate?: (name: string) => void; filter?: (c: Client) => boolean; label?: string; first?: Id[]; note?: (id: Id) => ReactNode }) {
  const s = useS(), [q, setQ] = useState(''), [k, setK] = useState(0), d = useDesktop();
  const recent = useMemo(() => { const n = new Map<Id, string>(); for (const x of Object.values(s.stops)) if (x.createdAt > (n.get(x.clientId) ?? '')) n.set(x.clientId, x.createdAt); return n; }, [s.stops]);
  if (value && s.clients[value]) { const c = s.clients[value]; return <Group label={label}><div className="flex h-10 items-center gap-2.5 rounded-lg bg-white pl-3 pr-1 ring-1 ring-inset ring-line lg:h-9"><span className="min-w-0 flex-1 truncate text-[0.9375rem] font-medium lg:text-[0.875rem]">{c.name}{c.area && !c.name.includes(c.area) && <span className="ml-2 font-normal text-mute">{c.area}</span>}</span><IconBtn label="Changer de client" className="!size-8 lg:!size-7" onClick={() => onChange(undefined)}><X className="!size-3.5" /></IconBtn></div></Group>; }
  const rank = (c: Client) => { const i = first?.indexOf(c.id) ?? -1; return i < 0 ? 999 : i; };
  const all = Object.values(s.clients).filter((c) => !c.archived && (!filter || filter(c)) && match(q, c.name, c.area)).sort((a, b) => rank(a) - rank(b) || (recent.get(b.id) ?? '').localeCompare(recent.get(a.id) ?? '')).slice(0, 30), can = !!q && !!onCreate && !all.some((c) => norm(c.name) === norm(q)), pick = () => (all[k] ? onChange(all[k].id) : can && onCreate!(q));
  return <Group label={label}><div className="card overflow-hidden ring-1 ring-line"><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute" /><input autoFocus={d} value={q} aria-label="Nom ou quartier" placeholder="Nom ou quartier" onChange={(e) => { setQ(e.target.value); setK(0); }} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setK(Math.min(all.length - 1, k + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setK(Math.max(0, k - 1)); } else if (e.key === 'Enter') { e.preventDefault(); pick(); } }} className="h-10 w-full bg-transparent pl-9 pr-3 placeholder:text-mute focus:outline-none lg:h-9" /></div>
    <div className="max-h-[46dvh] overflow-y-auto border-t border-line py-1 lg:max-h-72">{all.map((c, i) => <button key={c.id} type="button" ref={i === k ? (e) => e?.scrollIntoView({ block: 'nearest' }) : undefined} onMouseMove={() => k !== i && setK(i)} onClick={() => onChange(c.id)} className={cx('flex min-h-10 w-full items-center gap-3 px-3 text-left text-[0.9375rem] lg:min-h-8.5 lg:text-[0.875rem]', i === k && d && 'bg-tint')}><span className="min-w-0 flex-1 truncate">{c.name}{c.area && !c.name.includes(c.area) && <span className="ml-2 text-mute">{c.area}</span>}</span>{note && <span className="shrink-0 text-[0.75rem] text-mute">{note(c.id)}</span>}</button>)}
      {can && <button type="button" onClick={() => onCreate!(q)} className="flex min-h-10 w-full items-center gap-2 px-3 text-left text-[0.875rem] font-medium text-brand2 hover:bg-tint"><Plus className="size-4" />Ajouter « {q} »</button>}{!all.length && !can && <p className="px-3 py-2 text-[0.875rem] text-mute">Aucun client trouvé</p>}</div></div></Group>;
}

/** Lignes de produits : on tape un nom, Entrée, la quantité. Rien d'autre à l'écran que ce qui est pris. */
export function Lines({ value, onChange, usual = [], price, unit, stock, step, was }: { value: Line[]; onChange: (l: Line[]) => void; usual?: Id[]; price?: (p: Id) => string; unit?: (p: Id) => number; stock?: boolean; step?: (p: Id) => number; was?: (p: Id) => number | undefined }) {
  const s = useS(), [q, setQ] = useState(''), [open, setOpen] = useState(false), [k, setK] = useState(0), inp = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  const has = new Set(value.map((l) => l.p)), put = (p: Id, n: number) => onChange(value.map((l) => (l.p === p ? { ...l, q: n } : l)));
  const list = useMemo(() => Object.values(s.products).filter((p) => !p.archived && !has.has(p.id) && (!q || match(q, p.name, p.cat, p.sku, p.barcode))).sort((a, b) => Number(usual.includes(b.id)) - Number(usual.includes(a.id)) || b.low - a.low || a.name.localeCompare(b.name)).slice(0, 40), [s.products, q, value, usual]);
  const add = (p?: Product) => { if (!p) return; onChange([...value, { p: p.id, q: step?.(p.id) ?? 1 }]); setQ(''); setK(0); setTimeout(() => { const f = box.current?.querySelectorAll<HTMLInputElement>('[data-line] input'); f?.[f.length - 1]?.focus(); setOpen(false); }, 0); };
  return <div ref={box} className="card ring-1 ring-line">
    {value.map((l) => { const p = s.products[l.p], av = s.stock[l.p] ?? 0, w = was?.(l.p); return <div key={l.p} data-line className="flex items-center gap-2.5 border-b border-line py-1.5 pl-3 pr-2"><Thumb p={p} size={28} /><div className="min-w-0 flex-1"><div className="truncate text-[0.875rem] font-medium">{p?.name}</div><div className="num truncate text-[0.75rem] text-mute">{w !== undefined && w !== l.q ? <span className="font-medium text-warn">{qty(w)} prévus</span> : [price?.(l.p), stock && (l.q > av ? <span key="s" className="font-medium text-warn">{qty(av)} en stock</span> : `${qty(av)} en stock`)].filter(Boolean).map((x, i) => <span key={i}>{i ? ' · ' : ''}{x}</span>)}</div></div>
      <Stepper label={p?.name ?? ''} value={l.q} step={step?.(l.p) ?? 1} onChange={(n) => put(l.p, n)} onRemove={() => onChange(value.filter((x) => x.p !== l.p))} />{unit && <span className="num w-24 text-right text-[0.8125rem] max-lg:hidden">{dt(Math.round(l.q * unit(l.p)))}</span>}</div>; })}
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}><Plus className="pointer-events-none absolute left-4.5 top-1/2 size-4 -translate-y-1/2 text-faint" /><input ref={inp} value={q} role="combobox" aria-expanded={open} aria-label="Ajouter un produit" placeholder="Ajouter un produit" onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setK(0); setOpen(true); }} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setK(Math.min(list.length - 1, k + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setK(Math.max(0, k - 1)); } else if (e.key === 'Enter' && open) { e.preventDefault(); add(list[k]); } else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }} className="h-10 w-full bg-transparent pl-[3.1rem] pr-3 placeholder:text-mute focus:outline-none lg:h-9" /></div>
    {open && <div role="listbox" className="max-h-56 overflow-y-auto border-t border-line bg-bg/60 py-1" onMouseDown={(e) => e.preventDefault()}>{list.map((p, i) => <button key={p.id} type="button" role="option" aria-selected={i === k} onMouseEnter={() => setK(i)} onClick={() => add(p)} className={cx('flex h-10 w-full items-center gap-2.5 px-3 text-left text-[0.875rem] lg:h-9', i === k && 'bg-tint')}><Thumb p={p} size={24} /><span className="min-w-0 flex-1 truncate">{p.name}</span><span className="num text-[0.75rem] text-mute">{price?.(p.id) ?? qty(s.stock[p.id] ?? 0)}</span></button>)}{!list.length && <p className="px-3 py-2 text-[0.875rem] text-mute">Aucun produit trouvé</p>}</div>}
  </div>;
}

/** Photo ou PDF : l'envoi se fait en arrière-plan, l'identifiant revient quand c'est prêt. */
export function PhotoField({ value, onChange, label, pdf }: { value?: string; onChange: (id: string) => void; label: string; pdf?: boolean }) {
  const [busy, setBusy] = useState(false);
  return <label className="press flex h-11 cursor-pointer items-center gap-3 rounded-lg bg-white px-3 text-[0.875rem] font-medium ring-1 ring-inset ring-line hover:bg-bg">{busy ? <Loader2 className="size-5 animate-spin" /> : value ? <Check className="size-5 text-ok" /> : <Camera className="size-5 text-brand2" />}<span>{value ? 'Photo ajoutée, changer' : label}</span>
    <input type="file" accept={pdf ? 'image/*,application/pdf' : 'image/*'} className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); try { onChange(await upload(await shrink(f), f.name)); } catch (x) { toast((x as Error).message, 'bad'); } setBusy(false); }} /></label>;
}
export const FileLink = ({ id, label = 'Voir la pièce' }: { id: string; label?: string }) => <a href={`/api/files/${id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-brand2"><FileText className="size-4.5" />{label}</a>;
export const More = () => <ChevronRight className="size-5 text-faint" />;

export function Toasts({ top }: { top?: boolean }) {
  const ts = useStore((s) => s.toasts), d = useDesktop();
  return <div aria-live="polite" className={cx('pointer-events-none fixed inset-x-0 z-[70] flex flex-col items-center gap-2 px-4', d ? 'bottom-4 !items-start' : top ? 'top-[calc(8px+env(safe-area-inset-top))]' : 'bottom-[calc(72px+env(safe-area-inset-bottom))]')}><AnimatePresence>{ts.slice(-1).map((t) => (
    <motion.div key={t.id} layout initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ type: 'spring', stiffness: 500, damping: 36 }} className={cx('pointer-events-auto flex w-full max-w-[420px] items-center gap-2.5 rounded-xl py-0.5 pl-3.5 pr-1.5 text-[0.875rem] font-medium text-white shadow-lg', t.tone === 'bad' ? 'bg-bad' : 'bg-ink')}>
      {t.tone === 'ok' && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18, delay: 0.05 }} className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-ink"><Check className="size-3" strokeWidth={3} /></motion.span>}<span className="line-clamp-2 min-w-0 flex-1 py-1.5">{t.text}</span>
      {t.open && <button type="button" className="h-10 rounded-xl px-3 font-semibold text-mint" onClick={() => { dismiss(t.id); go(t.open!); }}>Voir</button>}
      {t.undo ? <button type="button" className="h-10 rounded-xl px-3 font-semibold text-mint" onClick={() => { dismiss(t.id); void undo(t.undo!); }}>Annuler</button> : <button type="button" aria-label="Fermer" className="grid size-10 place-items-center" onClick={() => dismiss(t.id)}><X className="size-4.5" /></button>}
    </motion.div>))}</AnimatePresence></div>;
}
export type { State };
