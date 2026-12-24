import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Camera, Check, ChevronLeft, ChevronRight, FileText, Loader2, Minus, Plus, Search, X } from 'lucide-react';
import type { Client, Id, Line, Product, State } from '@/domain/types';
import { match, norm, qty } from '@/domain/util';
import { useS, dismiss, undo, useStore, shrink, upload, toast } from './store';
import { back, go } from './router';

export const cx = (...a: (string | false | undefined | null)[]) => a.filter(Boolean).join(' ');
export function useDesktop() {
  const [d, set] = useState(() => matchMedia('(min-width: 1024px)').matches);
  useEffect(() => { const m = matchMedia('(min-width: 1024px)'), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return d;
}

type BtnProps = { tone?: 'main' | 'soft' | 'line' | 'ghost' | 'bad' | 'mint' | 'white'; size?: 'sm' | 'md' | 'lg'; full?: boolean; busy?: boolean; icon?: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>;
const TONE = { main: 'bg-brand text-white hover:bg-brand2', soft: 'bg-soft text-ink hover:bg-line', line: 'bg-white text-ink ring-1 ring-inset ring-line hover:bg-bg', ghost: 'text-brand2 hover:bg-tint', bad: 'bg-badbg text-bad hover:brightness-95', mint: 'bg-mint text-ink hover:brightness-105', white: 'bg-white text-ink hover:bg-bg' };
const SIZE = { sm: 'h-10 px-3.5 text-[15px] rounded-xl gap-1.5', md: 'h-12 px-5 text-base rounded-2xl gap-2', lg: 'h-15 px-6 text-lg rounded-[20px] gap-2.5' };
export function Btn({ tone = 'main', size = 'md', full, busy, icon, className, children, disabled, type = 'button', ...p }: BtnProps) {
  return <button type={type} disabled={disabled || busy} className={cx('press inline-flex shrink-0 items-center justify-center font-semibold disabled:opacity-45', TONE[tone], SIZE[size], full && 'w-full', className)} {...p}>{busy ? <Loader2 className="size-5 animate-spin" /> : icon}{children}</button>;
}
export function IconBtn({ label, children, className, ...p }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} className={cx('press grid size-11 shrink-0 place-items-center rounded-full hover:bg-soft', className)} {...p}>{children}</button>;
}

const PILL = { todo: 'bg-todobg text-todo', ok: 'bg-okbg text-ok', warn: 'bg-warnbg text-warn', bad: 'bg-badbg text-bad', plain: 'bg-soft text-mute', brand: 'bg-tint text-brand' };
export type Tone = keyof typeof PILL;
export const Pill = ({ tone = 'plain', children, className, icon }: { tone?: Tone; children: ReactNode; className?: string; icon?: ReactNode }) => <span className={cx('inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-[14px] font-semibold', PILL[tone], className)}>{icon}{children}</span>;

export function Head({ title, sub, right, onBack, big }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; onBack?: string | (() => void); big?: boolean }) {
  return (
    <div className="flex items-start gap-1 pb-4 pt-1">
      {onBack && <IconBtn label="Retour" className="-ml-2.5" onClick={() => (typeof onBack === 'string' ? back(onBack) : onBack())}><ChevronLeft className="size-6" /></IconBtn>}
      <div className={cx('min-w-0 flex-1', !!onBack && 'pt-1.5')}><h1 className={cx('disp leading-[1.1]', big ? 'text-[32px]' : 'text-[26px]')}>{title}</h1>{sub && <div className="mt-1 text-[15px] text-mute">{sub}</div>}</div>
      {right && <div className="flex shrink-0 items-center gap-2 pt-0.5">{right}</div>}
    </div>
  );
}
export function Section({ title, right, children, className }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={cx('mt-7 first:mt-0', className)}>{title && <div className="mb-2.5 flex min-h-9 items-center justify-between gap-3"><h2 className="text-[19px] font-bold tracking-tight">{title}</h2>{right}</div>}{children}</section>;
}
export const Empty = ({ text, action }: { text: string; action?: ReactNode }) => <div className="card flex flex-col items-center gap-4 px-6 py-9 text-center text-mute"><p className="max-w-[36ch] text-[16px]">{text}</p>{action}</div>;
export function Row({ onClick, left, title, sub, right, j, className }: { onClick?: () => void; left?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode; j?: string; className?: string }) {
  const T = onClick ? 'button' : 'div';
  return <T type={onClick ? 'button' : undefined} data-j={j} onClick={onClick} className={cx('flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left', onClick && 'transition-colors hover:bg-bg/70 active:bg-soft', className)}>{left}<span className="min-w-0 flex-1"><span className="block text-[16.5px] font-semibold leading-snug [overflow-wrap:anywhere]">{title}</span>{sub && <span className="mt-0.5 block text-[14.5px] leading-snug text-mute">{sub}</span>}</span>{right !== undefined && <span className="shrink-0 text-right">{right}</span>}</T>;
}
export const List = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cx('card divide-y divide-line overflow-hidden', className)}>{children}</div>;

export function Tabs<T extends string>({ value, onChange, items, className, dark }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode; n?: number }[]; className?: string; dark?: boolean }) {
  const id = useId();
  return <div role="tablist" className={cx('noscroll flex gap-1 overflow-x-auto rounded-2xl p-1', dark ? 'bg-white/10' : 'bg-soft', className)}>{items.map((i) => (
    <button key={i.id} role="tab" type="button" aria-selected={value === i.id} onClick={() => onChange(i.id)} className={cx('relative h-10 flex-1 whitespace-nowrap rounded-xl px-2.5 sm:px-3.5 text-[15.5px] font-semibold transition-colors', value === i.id ? 'text-ink' : dark ? 'text-white/80' : 'text-mute')}>
      {value === i.id && <motion.span layoutId={id} className="absolute inset-0 rounded-xl bg-white shadow-sm" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}<span className="relative">{i.label}{!!i.n && <span className="num ml-1.5 text-[14px] text-warn">{i.n}</span>}</span>
    </button>))}</div>;
}
export const Chip = ({ on, children, onClick, className }: { on?: boolean; children: ReactNode; onClick?: () => void; className?: string }) => <button type="button" aria-pressed={!!on} onClick={onClick} className={cx('press h-11 shrink-0 whitespace-nowrap rounded-xl px-4 text-[15.5px] font-semibold', on ? 'bg-brand text-white' : 'bg-white ring-1 ring-inset ring-line hover:bg-bg', className)}>{children}</button>;

/** Panneau : monte du bas sur téléphone, s'ouvre à droite sur ordinateur. */
const SheetCtx = createContext<() => void>(() => {});
export const useClose = () => useContext(SheetCtx);
export function Sheet({ title, onClose, children, foot, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean }) {
  const d = useDesktop(), ref = useRef<HTMLDivElement>(null), last = useRef<Element | null>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    last.current = document.activeElement; ref.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { const all = document.querySelectorAll('[data-sheet]'); if (all[all.length - 1] === ref.current) closeRef.current(); } if (e.key === 'Tab' && ref.current) { const f = [...ref.current.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,a[href]')]; if (!f.length) return; if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1)!.focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); } } };
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'; document.addEventListener('keydown', k);
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', k); (last.current as HTMLElement)?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-stretch lg:justify-end">
      <motion.div className="absolute inset-0 bg-ink/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div ref={ref} data-sheet role="dialog" aria-modal="true" tabIndex={-1} aria-label={typeof title === 'string' ? title : undefined} className={cx('relative flex max-h-[92dvh] w-full flex-col rounded-t-[28px] bg-bg outline-none lg:max-h-none lg:rounded-none lg:rounded-l-[28px]', wide ? 'lg:w-[760px]' : 'lg:w-[500px]')}
        initial={d ? { x: '100%' } : { y: '100%' }} animate={{ x: 0, y: 0 }} exit={d ? { x: '100%' } : { y: '100%' }} transition={{ type: 'spring', stiffness: 420, damping: 40 }}
        drag={d ? false : 'y'} dragListener={false}>
        <div className="flex items-center gap-2 px-5 pb-2 pt-4"><h2 className="disp min-w-0 flex-1 text-[24px] leading-tight">{title}</h2><IconBtn label="Fermer" className="-mr-2" onClick={onClose}><X className="size-6" /></IconBtn></div>
        <SheetCtx.Provider value={onClose}><div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-1">{children}</div>{foot && <div className="border-t border-line bg-white px-5 pt-3 lg:rounded-bl-[28px]" style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom))' }}>{foot}</div>}</SheetCtx.Provider>
      </motion.div>
    </div>
  );
}

const inputCls = 'h-13 w-full rounded-2xl bg-white px-4 text-[17px] text-ink ring-1 ring-inset ring-line placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-brand2';
export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) { return <label className={cx('block', className)}><span className="mb-1.5 block text-[15px] font-semibold">{label}</span>{children}{hint && <span className="mt-1.5 block text-[14px] text-mute">{hint}</span>}</label>; }
export const Group = ({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) => <div role="group" className={className}><div className="mb-1.5 text-[15px] font-semibold">{label}</div>{children}</div>;
export const Input = ({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) => <input className={cx(inputCls, className)} {...p} />;
export const Area = ({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} className={cx(inputCls, 'h-auto py-3 leading-snug', className)} {...p} />;
export const Select = ({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) => <select className={cx(inputCls, className)} {...p}>{children}</select>;

/** Nombre tapé librement, virgule ou point. */
export function Num({ value, onChange, suffix, className, dec = 3, ...p }: { value: number | undefined; onChange: (v: number | undefined) => void; suffix?: string; dec?: number } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const show = (v?: number) => (v === undefined || Number.isNaN(v) ? '' : String(Math.round(v * 1000) / 1000).replace('.', ','));
  const [t, setT] = useState(show(value)), last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setT(show(value)); } }, [value]);
  return <span className="relative block"><input inputMode={dec ? 'decimal' : 'numeric'} value={t} onFocus={(e) => e.target.select()} onChange={(e) => { const x = e.target.value.replace(/[^\d.,]/g, ''); setT(x); const n = x === '' ? undefined : Number(x.replace(',', '.')); if (n === undefined || !Number.isNaN(n)) { last.current = n; onChange(n); } }} className={cx(inputCls, 'num', suffix && 'pr-14', className)} {...p} />{suffix && <span className="pointer-events-none absolute inset-y-0 right-4 grid place-items-center text-[15px] text-mute">{suffix}</span>}</span>;
}
/** Montant en DT à l'écran, en millimes dans l'application. */
export const Money = ({ value, onChange, ...p }: { value?: number; onChange: (m: number | undefined) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) => <Num value={value === undefined ? undefined : value / 1000} onChange={(v) => onChange(v === undefined ? undefined : Math.round(v * 1000))} suffix="DT" {...p} />;

export function Stepper({ value, onChange, step = 1, big, min = 0, label }: { value: number; onChange: (v: number) => void; step?: number; big?: boolean; min?: number; label: string }) {
  const b = cx('press grid shrink-0 place-items-center rounded-full bg-tint text-brand disabled:opacity-35', big ? 'size-15' : 'size-11');
  return <div className="flex items-center gap-1" role="group" aria-label={label}>
    <button type="button" aria-label={`Moins, ${label}`} className={b} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}><Minus className={big ? 'size-7' : 'size-5'} strokeWidth={2.6} /></button>
    <input aria-label={label} inputMode="numeric" value={value} onFocus={(e) => e.target.select()} onChange={(e) => onChange(Math.max(min, Number(e.target.value.replace(/\D/g, '')) || 0))} className={cx('num bg-transparent text-center font-bold focus:outline-none', big ? 'disp w-20 text-[38px]' : 'w-13 text-[20px]')} />
    <button type="button" aria-label={`Plus, ${label}`} className={b} onClick={() => onChange(value + step)}><Plus className={big ? 'size-7' : 'size-5'} strokeWidth={2.6} /></button>
  </div>;
}
export const Toggle = ({ on, onChange, label, sub }: { on: boolean; onChange: (v: boolean) => void; label: ReactNode; sub?: ReactNode }) => (
  <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-4 py-1 text-left"><span className="min-w-0 flex-1"><span className="block text-[16.5px] font-semibold">{label}</span>{sub && <span className="mt-0.5 block text-[14.5px] text-mute">{sub}</span>}</span><span className={cx('flex h-8 w-13 shrink-0 items-center rounded-full p-1 transition-colors', on ? 'justify-end bg-brand2' : 'bg-[#b8c4c0]')}><motion.span layout className="size-6 rounded-full bg-white" transition={{ type: 'spring', stiffness: 600, damping: 36 }} /></span></button>
);

const HUES = ['#d8efe5', '#dfe7fb', '#ffe3d6', '#e6e0fb', '#d9eef6', '#f9dfe8'], INKS = ['#0a4a35', '#1b3f8f', '#8a3209', '#46319c', '#0b5570', '#8c1f49'];
const hue = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length;
export function Thumb({ p, size = 48 }: { p?: Product; size?: number }) {
  const [bad, setBad] = useState(false);
  if (p?.img && !bad) return <img src={p.img} alt="" width={size} height={size} loading="lazy" onError={() => setBad(true)} className="shrink-0 rounded-xl bg-white object-cover ring-1 ring-inset ring-line" style={{ width: size, height: size }} />;
  const h = hue(p?.name ?? '?'); return <span aria-hidden className="disp grid shrink-0 place-items-center rounded-xl" style={{ width: size, height: size, background: HUES[h], color: INKS[h], fontSize: size * 0.36 }}>{(p?.name ?? '?').split(' ').filter((w) => w.length > 2 && !/^(de|pot)$/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('')}</span>;
}
export function Face({ name, size = 44, img }: { name: string; size?: number; img?: string }) { const h = hue(name); return img ? <img src={img} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} /> : <span aria-hidden className="disp grid shrink-0 place-items-center rounded-full" style={{ width: size, height: size, background: HUES[h], color: INKS[h], fontSize: size * 0.38 }}>{name.split(' ').filter((w) => !/^(de|la|le|du)$/i.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>; }

export const SearchBox = ({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean }) => (
  <div className="relative"><Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-mute" /><input type="search" autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className={cx(inputCls, 'pl-11.5')} /></div>
);

/** Choix d'un client : recherche immédiate, création en une ligne si inconnu. */
export function ClientPicker({ value, onChange, onCreate, filter, label = 'Client' }: { value?: Id; onChange: (id?: Id) => void; onCreate?: (name: string) => void; filter?: (c: Client) => boolean; label?: string }) {
  const s = useS(), [q, setQ] = useState('');
  const recent = useMemo(() => { const n = new Map<Id, string>(); for (const x of Object.values(s.stops)) if (x.createdAt > (n.get(x.clientId) ?? '')) n.set(x.clientId, x.createdAt); return n; }, [s.stops]);
  if (value && s.clients[value]) { const c = s.clients[value]; return <Group label={label}><div className="flex h-15 items-center gap-3 rounded-2xl bg-white pl-3 pr-1.5 ring-1 ring-inset ring-line"><Face name={c.name} size={38} img={c.img} /><span className="min-w-0 flex-1 truncate text-[17px] font-semibold">{c.name}</span><Btn size="sm" tone="ghost" onClick={() => onChange(undefined)}>Changer</Btn></div></Group>; }
  const all = Object.values(s.clients).filter((c) => !c.archived && (!filter || filter(c)) && match(q, c.name, c.area)).sort((a, b) => (recent.get(b.id) ?? '').localeCompare(recent.get(a.id) ?? '')).slice(0, q ? 30 : 7);
  return <Group label={label}><SearchBox value={q} onChange={setQ} placeholder="Nom ou quartier" /><List className="mt-2">{all.map((c) => <Row key={c.id} left={<Face name={c.name} size={38} img={c.img} />} title={c.name} sub={c.area} onClick={() => onChange(c.id)} />)}{q && onCreate && !all.some((c) => norm(c.name) === norm(q)) && <Row left={<span className="grid size-[38px] place-items-center rounded-full bg-tint text-brand"><Plus className="size-5" /></span>} title={`Ajouter « ${q} »`} onClick={() => onCreate(q)} />}{!all.length && !onCreate && <p className="p-4 text-mute">Aucun client trouvé</p>}</List></Group>;
}

/** Quantités par produit. Les habituels d'abord, le reste derrière une recherche. */
export function Lines({ value, onChange, usual = [], price, stock, step }: { value: Line[]; onChange: (l: Line[]) => void; usual?: Id[]; price?: (p: Id) => string; stock?: boolean; step?: (p: Id) => number }) {
  const s = useS(), [q, setQ] = useState(''), [all, setAll] = useState(false);
  const cur = new Map(value.map((l) => [l.p, l.q]));
  const [pinned] = useState(() => [...new Set([...value.map((l) => l.p), ...usual])]);
  const list = useMemo(() => {
    const ps = Object.values(s.products).filter((p) => !p.archived);
    if (q) return ps.filter((p) => match(q, p.name, p.cat, p.sku, p.barcode));
    const first = pinned.map((i) => s.products[i]).filter(Boolean), extra = value.map((l) => s.products[l.p]).filter((p) => p && !pinned.includes(p.id));
    const base = [...first, ...extra]; return all || !base.length ? [...base, ...ps.filter((p) => !base.includes(p)).sort((a, b) => b.low - a.low)] : base;
  }, [s.products, q, all, pinned, value]);
  const put = (p: Id, n: number) => { const i = value.findIndex((l) => l.p === p); onChange(i < 0 ? (n ? [...value, { p, q: n }] : value) : n ? value.map((l, k) => (k === i ? { p, q: n } : l)) : value.filter((_, k) => k !== i)); };
  return <div>
    <SearchBox value={q} onChange={setQ} placeholder="Chercher un produit" />
    <div className="card mt-2 divide-y divide-line">{list.slice(0, q || all ? 60 : 12).map((p) => { const n = cur.get(p.id) ?? 0, av = s.stock[p.id] ?? 0; return (
      <div key={p.id} className={cx('flex items-center gap-3 py-2 pl-3 pr-2', n > 0 && 'bg-tint/45')}><Thumb p={p} size={44} /><div className="min-w-0 flex-1"><div className="text-[16px] font-semibold leading-tight">{p.name}</div><div className="mt-0.5 text-[14px] text-mute">{[price?.(p.id), stock && (n > av ? <span key="s" className="font-semibold text-warn">{qty(av)} en stock</span> : `${qty(av)} en stock`)].filter(Boolean).map((x, i) => <span key={i}>{i ? ' · ' : ''}{x}</span>)}</div></div>
        {n ? <Stepper label={p.name} value={n} step={step?.(p.id) ?? 1} onChange={(v) => put(p.id, v)} /> : <button type="button" aria-label={`Ajouter ${p.name}`} className="press grid size-11 place-items-center rounded-full bg-tint text-brand" onClick={() => put(p.id, step?.(p.id) ?? 1)}><Plus className="size-5" strokeWidth={2.6} /></button>}</div>); })}
      {!list.length && <p className="p-4 text-mute">Aucun produit trouvé</p>}</div>
    {!q && !all && <Btn tone="ghost" size="sm" className="mt-1" onClick={() => setAll(true)}>Voir tous les produits</Btn>}
  </div>;
}

/** Photo ou PDF : l'envoi se fait en arrière-plan, l'identifiant revient quand c'est prêt. */
export function PhotoField({ value, onChange, label, pdf }: { value?: string; onChange: (id: string) => void; label: string; pdf?: boolean }) {
  const [busy, setBusy] = useState(false);
  return <label className="press flex h-15 cursor-pointer items-center gap-3 rounded-2xl bg-white px-4 font-semibold ring-1 ring-inset ring-line hover:bg-bg">{busy ? <Loader2 className="size-5 animate-spin" /> : value ? <Check className="size-5 text-ok" /> : <Camera className="size-5 text-brand2" />}<span>{value ? 'Photo ajoutée, changer' : label}</span>
    <input type="file" accept={pdf ? 'image/*,application/pdf' : 'image/*'} className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); try { onChange(await upload(await shrink(f), f.name)); } catch (x) { toast((x as Error).message, 'bad'); } setBusy(false); }} /></label>;
}
export const FileLink = ({ id, label = 'Voir la pièce' }: { id: string; label?: string }) => <a href={`/api/files/${id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-brand2"><FileText className="size-4.5" />{label}</a>;
export const More = () => <ChevronRight className="size-5 text-faint" />;

export function Toasts({ top }: { top?: boolean }) {
  const ts = useStore((s) => s.toasts), d = useDesktop();
  return <div aria-live="polite" className={cx('pointer-events-none fixed inset-x-0 z-[70] flex flex-col items-center gap-2 px-4', d ? 'bottom-6' : top ? 'top-[calc(8px+env(safe-area-inset-top))]' : 'bottom-[calc(92px+env(safe-area-inset-bottom))]')}><AnimatePresence>{ts.map((t) => (
    <motion.div key={t.id} layout initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ type: 'spring', stiffness: 500, damping: 36 }} className={cx('pointer-events-auto flex w-full max-w-[460px] items-center gap-3 rounded-2xl py-2 pl-4 pr-2 text-[15.5px] font-medium text-white shadow-lg', t.tone === 'bad' ? 'bg-bad' : 'bg-ink')}>
      {t.tone === 'ok' && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18, delay: 0.05 }} className="grid size-6 shrink-0 place-items-center rounded-full bg-mint text-ink"><Check className="size-4" strokeWidth={3} /></motion.span>}<span className="line-clamp-2 min-w-0 flex-1 py-1.5">{t.text}</span>
      {t.open && <button type="button" className="h-10 rounded-xl px-3 font-bold text-mint" onClick={() => { dismiss(t.id); go(t.open!); }}>Voir</button>}
      {t.undo ? <button type="button" className="h-10 rounded-xl px-3 font-bold text-mint" onClick={() => { dismiss(t.id); void undo(t.undo!); }}>Annuler</button> : <button type="button" aria-label="Fermer" className="grid size-10 place-items-center" onClick={() => dismiss(t.id)}><X className="size-4.5" /></button>}
    </motion.div>))}</AnimatePresence></div>;
}
export type { State };
